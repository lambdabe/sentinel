import Link from "next/link";
import { getTrendingPools } from "@/lib/cg";
import TokenSearch from "./TokenSearch";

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
    <div className="min-h-screen bg-[#0a0e14] text-slate-200">
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between max-w-6xl mx-auto">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🛡️</span>
          <div>
            <h1 className="text-lg font-bold tracking-tight">SENTINEL</h1>
            <p className="text-xs text-slate-400">Autonomous rug &amp; liquidity risk agent</p>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Data:{" "}
          <a href="https://www.coingecko.com/en/api" className="text-emerald-400 hover:underline" target="_blank">
            CoinGecko API
          </a>
        </p>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        <p className="text-sm text-slate-400 max-w-2xl mb-10">
          Don&apos;t ask whether a token is safe. Ask how quickly you can get out when everyone else does. SENTINEL scores Solana tokens on
          exit-liquidity fragility using live CoinGecko onchain data — every number is sourced and explainable.
        </p>

        <section className="mb-10">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-3">Analyze a token</h2>
          <TokenSearch />
        </section>

        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-3">Top Solana pools by 24h volume</h2>
          {error && <p className="text-red-400 text-sm">CoinGecko API error: {error}</p>}
          <div className="grid gap-2">
            {pools.map((p) => {
              const a = p.attributes;
              const baseAddr = (p as { relationships?: { base_token?: { data?: { id?: string } } } }).relationships?.base_token?.data?.id;
              const base = a.name.split(" / ")[0];
              const baseId = baseAddr?.replace(/^solana_/, "");
              return (
                <Link
                  key={p.id}
                  href={baseId ? `/token/${baseId}` : "#"}
                  className="flex items-center justify-between bg-white/[0.03] border border-white/5 rounded-lg px-4 py-3 hover:border-emerald-500/30 transition-colors"
                >
                  <div>
                    <p className="font-semibold">{base}</p>
                    <p className="text-xs text-slate-500">{a.name} · created {new Date(a.pool_created_at).toLocaleDateString()}</p>
                  </div>
                  <div className="text-right text-sm">
                    <p>Depth ${Math.round(Number(a.reserve_in_usd)).toLocaleString()}</p>
                    <p className="text-xs text-slate-500">Vol ${Math.round(Number(a.h24_volume_usd)).toLocaleString()} · {a.h24_tx_count} tx</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </main>
      <footer className="max-w-6xl mx-auto px-6 py-8 text-xs text-slate-600">
        Market data by CoinGecko · Built for the Long Tail: AI Agents hackathon
      </footer>
    </div>
  );
}
