import { NextRequest, NextResponse } from "next/server";
import { cg, getToken, getTopPoolsForToken, getTopHolders, SOLANA, WSOL } from "@/lib/cg";
import { computeRisk } from "@/lib/risk";

export const dynamic = "force-dynamic";

const MAX_ANALYZED = 10;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await ctx.params;
  try {
    const res = await cg<{ data: { attributes: { wallet_address: string; total_value_usd: string; total_holdings?: number; balances: {
      address: string; token_type: string; name: string; symbol: string; balance: string; price_usd: string;
      value_usd: string; h24_price_change_percentage: string; total_reserve_in_usd: string;
    }[] } } }>(`/onchain/wallets/${wallet}/balances`, { networks: SOLANA });

    const attrs = res.data.attributes;
    const all = (attrs.balances || [])
      .map((b) => ({ ...b, addr: b.token_type === "native" ? WSOL : b.address }))
      .filter((b) => b.value_usd && parseFloat(b.value_usd) > 100 && b.token_type !== "nft")
      .sort((a, b) => parseFloat(b.value_usd) - parseFloat(a.value_usd));

    const analyzed = all.slice(0, MAX_ANALYZED);
    const rows = await Promise.all(
      analyzed.map(async (b) => {
        try {
          const token = await getToken(b.addr);
          const pools = await getTopPoolsForToken(b.addr);
          let holders: { top10Pct: number | null; topWallet: null; total: number } | undefined;
          try {
            const h = await getTopHolders(b.addr);
            const list = h.data.attributes.holders || [];
            holders = {
              top10Pct: list.slice(0, 10).reduce((s, w) => s + parseFloat(w.percentage), 0) || null,
              topWallet: null,
              total: list.length,
            };
          } catch { holders = undefined; }
          const risk = computeRisk({ token, pools, holders });
          const vol24 = parseFloat(token.attributes.volume_usd?.h24 || "0");
          const tx24 = pools.reduce((s, p) => {
            const t = p.attributes.transactions?.h24;
            return s + (t ? t.buys + t.sells : 0);
          }, 0);
          return {
            address: b.addr,
            name: b.name,
            symbol: b.symbol,
            image_url: token.attributes.image_url,
            balance: parseFloat(b.balance),
            value_usd: parseFloat(b.value_usd),
            price_usd: parseFloat(b.price_usd),
            change24h: parseFloat(b.h24_price_change_percentage || "0"),
            liquidity: parseFloat(b.total_reserve_in_usd || "0"),
            volume24h: vol24,
            tx24h: tx24,
            risk: { score: risk.score, level: risk.level, topSignal: [...risk.signals].sort((x, y) => y.value * y.weight - x.value * x.weight)[0]?.label ?? null },
          };
        } catch {
          // token not analyzable (e.g. LP/NFT-like) — still show with unknown risk
          return {
            address: b.addr, name: b.name, symbol: b.symbol, image_url: null,
            balance: parseFloat(b.balance), value_usd: parseFloat(b.value_usd),
            price_usd: parseFloat(b.price_usd), change24h: parseFloat(b.h24_price_change_percentage || "0"),
            liquidity: parseFloat(b.total_reserve_in_usd || "0"), volume24h: 0, tx24h: 0,
            risk: { score: -1, level: "UNKNOWN", topSignal: null },
          };
        }
      }),
    );

    const atRiskValue = rows.filter((r) => r.risk.level === "HIGH" || r.risk.level === "CRITICAL").reduce((s, r) => s + r.value_usd, 0);
    return NextResponse.json({
      ok: true,
      wallet,
      totalValue: parseFloat(attrs.total_value_usd || "0"),
      analyzedValue: rows.reduce((s, r) => s + r.value_usd, 0),
      atRiskValue,
      rows,
      shown: analyzed.length,
      holdings: attrs.total_holdings,
      asOf: new Date().toISOString(),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}
