"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { levelFor } from "@/lib/risk";

type Analysis = {
  ok: boolean;
  error?: string;
  token: {
    id: string; address: string; name: string; symbol: string; image_url: string | null;
    price_usd: string; fdv_usd: string | null; market_cap_usd: string | null;
    volume_usd: Record<string, string>; price_change_percentage: Record<string, string>;
    total_reserve_in_usd: string | null;
  };
  holders?: { top10Pct: number | null; topWallet: { address: string; pct: number } | null; total: number };
  pools: { address: string; name: string; reserve_in_usd: string; h24_volume_usd: string; h24_tx_count: string; pool_created_at: string }[];
  ohlcv: { t: number; o: number; h: number; l: number; v: number }[];
  risk: { score: number; level: string; summary: string; asOf: string; signals: { key: string; label: string; value: number; raw: string; rule: string; source: string; detail: string; weight: number }[] };
  exit: null | { positionValueUsd: number; executionValueUsd: number; avgPriceImpactPct: number; worstPoolImpactPct: number; level: string; note: string };
};

const LV: Record<string, string> = {
  HEALTHY: "text-emerald-300 bg-emerald-500/10",
  ELEVATED: "text-amber-300 bg-amber-500/10",
  HIGH: "text-orange-300 bg-orange-500/10",
  CRITICAL: "text-red-300 bg-red-500/10",
};

// Client-side constant-product exit sim, mirrors src/lib/risk.ts.
function clientSim(pools: Analysis["pools"], price: number, amount: number, symbol: string) {
  let usable = pools
    .map((p) => ({ address: p.address, name: p.name, reserveInUsd: Number(p.reserve_in_usd) }))
    .filter((p) => p.reserveInUsd > 1000);
  const matching = usable.filter((p) => p.name.split(" / ")[0] === symbol);
  if (matching.length > 0) usable = matching;
  usable = usable.slice(0, 5).sort((a, b) => b.reserveInUsd - a.reserveInUsd);
  let remaining = amount;
  let received = 0;
  let worst = 0;
  for (const p of usable) {
    if (remaining <= 0) break;
    const X = p.reserveInUsd / price;
    const Y = p.reserveInUsd;
    const sell = Math.min(remaining, X * 0.15);
    const gross = Y - (X * Y) / (X + sell);
    received += gross;
    worst = Math.max(worst, (1 - gross / (sell * price)) * 100);
    remaining -= sell;
  }
  const posVal = amount * price;
  const impact = posVal > 0 ? (1 - (received + remaining * price) / posVal) * 100 : 0;
  return { positionValueUsd: posVal, executionValueUsd: received + remaining * price, avgPriceImpactPct: impact, worstPoolImpactPct: worst, level: levelFor(Math.max(0, Math.min(100, impact / 25 * 100))), unsoldPct: posVal > 0 ? (remaining * price) / posVal * 100 : 0, poolsUsed: usable.length };
}

const usd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(2)}`);
const fmt = (n: number, d = 0) => n.toLocaleString(undefined, { maximumFractionDigits: d });

function scoreColor(v: number) {
  return v >= 75 ? "bg-red-500" : v >= 55 ? "bg-orange-500" : v >= 35 ? "bg-amber-500" : "bg-emerald-500";
}

export default function TokenPage() {
  const { address } = useParams<{ address: string }>() as { address: string };
  const [data, setData] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [amountStr, setAmountStr] = useState("1000000000");

  useEffect(() => {
    setData(null); setError(null);
    fetch(`/api/analysis/${address}`)
      .then((r) => r.json())
      .then((j: Analysis) => { if (j.ok) setData(j); else setError(j.error || "Unknown error"); })
      .catch((e) => setError(String(e)));
  }, [address]);

  const price = Number(data?.token.price_usd || 0);
  const sim = useMemo(
    () => (data && price > 0 && Number(amountStr) > 0 ? clientSim(data.pools, price, Number(amountStr), data.token.symbol) : null),
    [data, price, amountStr],
  );

  const maxVol = data ? Math.max(...data.ohlcv.map((c) => c.v), 1) : 1;

  return (
    <div className="min-h-screen bg-[#0a0c10] text-slate-200">
      <header className="border-b border-white/[0.07] sticky top-0 bg-[#0a0c10]/90 backdrop-blur z-40">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-[5px] bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center text-[11px] font-black text-black">S</span>
            <span className="font-semibold tracking-tight text-sm">SENTINEL</span>
          </Link>
          <Link href="/" className="text-sm text-slate-400 hover:text-white">← Back to scan</Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        {error && <p className="text-red-400 text-sm font-mono">{error}</p>}
        {!data && !error && <p className="text-slate-400 animate-pulse">Gathering CoinGecko signals…</p>}

        {data && (
          <div className="space-y-10">
            {/* Token header row */}
            <div className="flex flex-wrap items-center justify-between gap-6 pb-6 border-b border-white/[0.07]">
              <div className="flex items-center gap-4">
                {data.token.image_url ? <img src={data.token.image_url} alt="" className="w-11 h-11 rounded-full" /> : <div className="w-11 h-11 rounded-full bg-white/10" />}
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight">{data.token.name}<span className="text-slate-500 font-normal"> · {data.token.symbol}</span></h1>
                  <p className="text-[11px] text-slate-600 font-mono">{data.token.address}</p>
                </div>
              </div>
              <div className="flex gap-8">
                <M label="Price" v={`$${Number(data.token.price_usd).toPrecision(4)}`} />
                <M label="FDV" v={usd(Number(data.token.fdv_usd || 0))} />
                <M label="24h Δ" v={`${Number(data.token.price_change_percentage?.h24 || 0) >= 0 ? "+" : ""}${Number(data.token.price_change_percentage?.h24 || 0).toFixed(1)}%`} tone={Number(data.token.price_change_percentage?.h24 || 0) >= 0 ? "up" : "down"} />
                <M label="24h Volume" v={usd(Number(data.token.volume_usd?.h24 || 0))} />
                <M label="Tx 24h" v={fmt(data.pools.reduce((s, p) => s + (parseInt(p.h24_tx_count) || 0), 0))} />
                <M label="Liquidity" v={usd(Number(data.token.total_reserve_in_usd || 0))} />
              </div>
            </div>

            {/* Score + simulator */}
            <div className="grid md:grid-cols-[280px_1fr] gap-px bg-white/[0.07] border border-white/[0.07] rounded-lg overflow-hidden">
              <div className="bg-[#0a0c10] p-6 flex flex-col items-center justify-center gap-3">
                <span className={`text-[11px] font-bold tracking-wider px-3 py-1 rounded ${LV[data.risk.level]}`}>{data.risk.level}</span>
                <div className="flex items-start">
                  <span className="text-6xl font-semibold tabular-nums tracking-tight">{data.risk.score}</span>
                  <span className="text-slate-600 mt-2">/100</span>
                </div>
                <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                  <div className={`h-full ${scoreColor(data.risk.score)}`} style={{ width: `${data.risk.score}%` }} />
                </div>
                <p className="text-[11px] text-slate-500 text-center leading-relaxed">{data.risk.summary}</p>
              </div>

              <div className="bg-[#0a0c10] p-6">
                <div className="flex items-baseline justify-between mb-1">
                  <h3 className="text-sm font-semibold text-slate-200">Exit Liquidity Simulator</h3>
                  <span className="text-[11px] text-slate-600">constant-product · 15% absorption cap per pool</span>
                </div>
                <div className="flex items-end gap-4 my-4">
                  <label className="text-sm">
                    <span className="block text-[11px] uppercase tracking-wider text-slate-500 mb-1">Tokens to sell</span>
                    <input value={amountStr} onChange={(e) => setAmountStr(e.target.value.replace(/[^\d.]/g, ""))} className="bg-white/[0.04] border border-white/10 rounded-md px-3 py-2 w-60 font-mono text-sm tabular-nums outline-none focus:border-amber-400/50" />
                  </label>
                  <div className="pb-2 text-sm text-slate-400">≈ <span className="text-slate-100 font-medium tabular-nums">{usd(Number(amountStr) * price)}</span></div>
                </div>
                {sim && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-white/[0.07] border border-white/[0.07] rounded-md overflow-hidden">
                    <Cell label="Position value" v={usd(sim.positionValueUsd)} />
                    <Cell label="Est. execution value" v={usd(sim.executionValueUsd)} />
                    <Cell label="Est. price impact" v={`${sim.avgPriceImpactPct.toFixed(2)}%`} />
                    <Cell label="Worst pool impact" v={`${sim.worstPoolImpactPct.toFixed(1)}%`} />
                  </div>
                )}
                {sim && (
                  <div className="mt-3 flex items-center gap-3">
                    <span className={`text-[11px] font-bold tracking-wider px-3 py-1 rounded ${LV[sim.level]}`}>{sim.level} EXIT RISK</span>
                    {sim.unsoldPct > 0.01 && (
                      <p className="text-amber-400/90 text-xs">
                        Only {(100 - sim.unsoldPct).toFixed(0)}% routable through {sim.poolsUsed} pool(s) — the rest has no realistic path out.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Timeline */}
            <div>
              <div className="flex items-baseline justify-between mb-4">
                <h3 className="text-sm font-semibold text-slate-200">Risk Timeline — hourly volume, last 24h</h3>
                <span className="text-[11px] text-slate-600">deepest pool OHLCV · CoinGecko</span>
              </div>
              {data.ohlcv.length > 1 ? (
                <div className="flex items-end gap-[3px] h-28 border-b border-white/[0.07]">
                  {data.ohlcv.map((c, i) => (
                    <div key={i} className="flex-1 h-full flex items-end group relative min-w-[3px]">
                      <div
                        className={`w-full rounded-t-sm ${c.v / maxVol > 0.6 ? "bg-red-500/70" : c.v / maxVol > 0.3 ? "bg-amber-500/70" : "bg-slate-600"}`}
                        style={{ height: `${Math.max((c.v / maxVol) * 100, 2)}%` }}
                      />
                      <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block whitespace-nowrap bg-black/90 text-[10px] px-2 py-1 rounded border border-white/10 z-10">
                        {new Date(c.t * 1000).toLocaleTimeString()} · vol ${fmt(c.v)} · price ${c.o.toPrecision(4)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-500 text-sm">No OHLCV history available for this pool (too new or too thin).</p>
              )}
            </div>

            {/* Signals */}
            <div>
              <div className="flex items-baseline justify-between mb-4">
                <h3 className="text-sm font-semibold text-slate-200">Signals</h3>
                <span className="text-[11px] text-slate-600">deterministic · every number sourced</span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-white/[0.07]">
                    <th className="py-2.5 font-medium">Signal</th>
                    <th className="py-2.5 font-medium">Value</th>
                    <th className="py-2.5 font-medium w-48">Danger</th>
                    <th className="py-2.5 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {data.risk.signals.map((s) => (
                    <tr key={s.key} className="border-b border-white/[0.05] align-top">
                      <td className="py-3">
                        <p className="font-medium">{s.label}</p>
                        <p className="text-xs text-slate-500 max-w-md mt-0.5">{s.detail}</p>
                      </td>
                      <td className="py-3 font-mono tabular-nums text-slate-200 whitespace-nowrap">{s.raw}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1 w-24 rounded-full bg-white/10 overflow-hidden">
                            <div className={`h-full ${scoreColor(s.value)}`} style={{ width: `${s.value}%` }} />
                          </div>
                          <span className="font-mono tabular-nums text-xs text-slate-400">{s.value}</span>
                        </div>
                        <p className="text-[10px] text-slate-600 mt-1">rule: {s.rule}</p>
                      </td>
                      <td className="py-3 font-mono text-[10px] text-slate-600 max-w-xs break-all">{s.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pools + holders */}
            <div className="grid md:grid-cols-[2fr_1fr] gap-10">
              <div>
                <h3 className="text-sm font-semibold text-slate-200 mb-4">Pools</h3>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-white/[0.07]">
                      <th className="py-2.5 font-medium">Pool</th>
                      <th className="py-2.5 font-medium text-right">Volume 24h</th>
                      <th className="py-2.5 font-medium text-right">Tx 24h</th>
                      <th className="py-2.5 font-medium text-right">Liquidity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.pools.map((p) => (
                      <tr key={p.address} className="border-b border-white/[0.05]">
                        <td className="py-3">{p.name}</td>
                        <td className="py-3 text-right font-mono tabular-nums">{usd(Number(p.h24_volume_usd))}</td>
                        <td className="py-3 text-right font-mono tabular-nums text-slate-400">{Number(p.h24_tx_count).toLocaleString()}</td>
                        <td className="py-3 text-right font-mono tabular-nums text-slate-400">{usd(Number(p.reserve_in_usd))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-200 mb-4">Holder concentration</h3>
                {data.holders?.top10Pct != null ? (
                  <div className="space-y-3 text-sm">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-semibold tabular-nums">{data.holders.top10Pct.toFixed(1)}%</span>
                      <span className="text-slate-500 text-xs">of supply in top 10 wallets</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-amber-500" style={{ width: `${Math.min(data.holders.top10Pct, 100)}%` }} />
                    </div>
                    {data.holders.topWallet && (
                      <p className="text-xs text-slate-600 font-mono break-all">largest: {data.holders.topWallet.address.slice(0, 14)}… ({data.holders.topWallet.pct.toFixed(1)}%)</p>
                    )}
                  </div>
                ) : (
                  <p className="text-slate-500 text-sm">Holder data unavailable for this token.</p>
                )}
              </div>
            </div>
          </div>
        )}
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

function M({ label, v, tone }: { label: string; v: string; tone?: "up" | "down" }) {
  return (
    <div className="text-right">
      <p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`text-sm font-medium tabular-nums ${tone === "up" ? "text-emerald-400" : tone === "down" ? "text-red-400" : "text-slate-100"}`}>{v}</p>
    </div>
  );
}

function Cell({ label, v }: { label: string; v: string }) {
  return (
    <div className="bg-[#0a0c10] px-4 py-3">
      <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">{label}</p>
      <p className="text-base font-medium tabular-nums text-slate-100">{v}</p>
    </div>
  );
}
