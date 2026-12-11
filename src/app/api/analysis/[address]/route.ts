import { NextRequest, NextResponse } from "next/server";
import { getToken, getTopPoolsForToken, getTopHolders, getOHLCV } from "@/lib/cg";
import { computeRisk, simulateExit, RiskResult, ExitEstimate } from "@/lib/risk";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  const amount = parseFloat(req.nextUrl.searchParams.get("amount") || "0") || 0;
  try {
    const token = await getToken(address);
    const pools = await getTopPoolsForToken(address);

    let holders: RiskInputsLike["holders"] = undefined;
    try {
      const h = await getTopHolders(address);
      const attrs = h.data.attributes;
      const list: { rank: number; address: string; label: string | null; percentage: string; value: string }[] = attrs.holders || [];
      const top10 = list.slice(0, 10).reduce((s, w) => s + parseFloat(w.percentage), 0);
      holders = {
        top10Pct: top10 || null,
        topWallet: list[0] ? { address: list[0].address, pct: parseFloat(list[0].percentage) } : null,
        total: list.length,
      };
    } catch {
      holders = undefined; // some tokens have no holder data — signals degrade gracefully
    }

    const deepest = pools.slice().sort((x, y) => parseFloat(y.attributes.reserve_in_usd) - parseFloat(x.attributes.reserve_in_usd))[0];
    let ohlcv: { o: number; h: number; l: number; v: number; t: number }[] = [];
    if (deepest) {
      try {
        const raw = await getOHLCV(deepest.attributes.address, "hour", 1);
        ohlcv = raw.slice(-24).map((r) => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], v: +r[5] }));
      } catch {
        ohlcv = [];
      }
    }

    const risk: RiskResult = computeRisk({ token, pools, holders, ohlcv });
    const exit: ExitEstimate | null = amount > 0 ? simulateExit(pools, token, amount) : null;

    return NextResponse.json({
      ok: true,
      token: {
        id: token.id,
        address: token.attributes.address,
        name: token.attributes.name,
        symbol: token.attributes.symbol,
        image_url: token.attributes.image_url,
        price_usd: token.attributes.price_usd,
        fdv_usd: token.attributes.fdv_usd,
        market_cap_usd: token.attributes.market_cap_usd,
        volume_usd: token.attributes.volume_usd,
        price_change_percentage: token.attributes.price_change_percentage,
        total_reserve_in_usd: token.attributes.total_reserve_in_usd,
      },
      holders,
      pools: pools.slice(0, 5).map((p) => {
        const t = p.attributes.transactions?.h24;
        return {
          id: p.id,
          address: p.attributes.address,
          name: p.attributes.name,
          reserve_in_usd: p.attributes.reserve_in_usd,
          h24_volume_usd: p.attributes.volume_usd?.h24 ?? p.attributes.h24_volume_usd ?? "0",
          h24_tx_count: String((t ? t.buys + t.sells : 0)),
          pool_created_at: p.attributes.pool_created_at,
        };
      }),
      ohlcv,
      risk,
      exit,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}

interface RiskInputsLike {
  holders?: { top10Pct: number | null; topWallet: { address: string; pct: number } | null; total: number };
}
