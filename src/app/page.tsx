import Link from "next/link";
import { getTrendingPools } from "@/lib/cg";
import TokenSearch from "./TokenSearch";
import WalletButton from "./components/WalletButton";

export const dynamic = "force-dynamic";

export default async function Home() {
  let pools: Awaited<ReturnType<typeof getTrendingPools>> = [];
  let error: string | null = null;
  try {
    pools = (await getTrendingPools()).slice(0, 15);
  } catch (e) {
    error = String(e instanceof Error ? e.message : e);
  }

  return (
    <div className="min-h-screen bg-[#0a0c10] text-slate-200">
      <header className="border-b border-white/[0.07] sticky top-0 bg-[#0a0c10]/90 backdrop-blur z-40">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-[5px] bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center text-[11px] font-black text-black">S</span>
            <span className="font-semibold tracking-tight text-sm">SENTINEL</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-500 hidden md:block">Exit-liquidity risk · CoinGecko onchain data</span>
            <WalletButton />
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-12">
        {/* Hero */}
        <section className="mb-14">
          <p className="text-[11px] uppercase tracking-[0.2em] text-amber-400/90 font-semibold mb-3">Solana · Long-tail tokens</p>
          <h1 className="text-4xl md:text-5xl font-semibold tracking-tight leading-[1.1] max-w-2xl">
            Price is a story.<br />
            <span className="text-slate-400">Liquidity is the exit.</span>
          </h1>
          <p className="mt-4 text-slate-400 max-w-xl text-sm leading-relaxed">
            SENTINEL scores every Solana token on one question charts won&apos;t answer: if everyone sold right now, how much would you actually walk away with? Live CoinGecko onchain data, constant-product math, zero fabricated numbers.
          </p>
        </section>

        <section className="mb-14 grid md:grid-cols-[1fr_auto] gap-6 items-end">
          <TokenSearch />
          <p className="text-xs text-slate-500">or open your portfolio → <span className="text-slate-300">Connect Wallet</span></p>
        </section>

        {/* Pools table */}
        <section>
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-300">Top Solana pools</h2>
            <span className="text-xs text-slate-500">sorted by 24h volume · CoinGecko</span>
          </div>
          {error && <p className="text-red-400 text-sm font-mono">{error}</p>}
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-white/[0.07]">
                <th className="py-2.5 font-medium">Pool</th>
                <th className="py-2.5 font-medium text-right">24h Volume</th>
                <th className="py-2.5 font-medium text-right">Transactions</th>
                <th className="py-2.5 font-medium text-right">Liquidity</th>
                <th className="py-2.5 font-medium text-right">Vol / Liq</th>
                <th className="py-2.5 font-medium text-right">Age</th>
              </tr>
            </thead>
            <tbody>
              {pools.map((p) => {
                const a = p.attributes;
                const rel = (p as { relationships?: { base_token?: { data?: { id?: string } } } }).relationships?.base_token?.data?.id;
                const baseId = rel?.replace(/^solana_/, "");
                const base = a.name.split(" / ")[0];
                const t = a.transactions?.h24;
                const tx = t ? t.buys + t.sells : 0;
                const reserve = parseFloat(a.reserve_in_usd) || 0;
                const vol = parseFloat(a.volume_usd?.h24 || a.h24_volume_usd) || 0;
                const churn = reserve > 0 ? vol / reserve : 0;
                const age = Date.now() - new Date(a.pool_created_at).getTime();
                const ageDays = Math.floor(age / 86400000);
                return (
                  <Link
                    key={p.id}
                    href={baseId ? `/token/${baseId}` : "#"}
                    className="contents"
                  >
                    <tr className="border-b border-white/[0.05] hover:bg-white/[0.03] transition-colors cursor-pointer">
                      <td className="py-3 font-medium">{base}<span className="text-slate-600 font-normal"> · {a.name.split(" / ").slice(1).join(" / ")}</span></td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-100">${Math.round(vol).toLocaleString()}</td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-400">{tx.toLocaleString()}</td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-400">${Math.round(reserve).toLocaleString()}</td>
                      <td className={`py-3 text-right font-mono tabular-nums ${churn > 3 ? "text-orange-400" : "text-slate-400"}`}>{churn.toFixed(2)}×</td>
                      <td className="py-3 text-right text-slate-500">{ageDays < 1 ? "today" : ageDays < 30 ? `${ageDays}d` : ageDays < 365 ? `${Math.floor(ageDays / 30)}mo` : `${(ageDays / 365).toFixed(1)}y`}</td>
                    </tr>
                  </Link>
                );
              })}
            </tbody>
          </table>
          <p className="text-[11px] text-slate-600 mt-3">Vol / Liq above 3× is a churn pattern SENTINEL treats as a fragility signal. Click any pool to run a full risk scan on its base token.</p>
        </section>
      </main>
      <footer className="border-t border-white/[0.05]">
        <div className="max-w-6xl mx-auto px-6 py-6 text-xs text-slate-600 flex justify-between">
          <span>Market data by <a href="https://www.coingecko.com/en/api" className="hover:text-slate-400">CoinGecko API</a></span>
          <span>Built for the Long Tail: AI Agents hackathon · Dec 2026</span>
        </div>
      </footer>
    </div>
  );
}
