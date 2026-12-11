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

const LEVEL_STYLE: Record<string, string> = {
  HEALTHY: "text-emerald-400 border-emerald-500/40 bg-emerald-500/10",
  ELEVATED: "text-amber-400 border-amber-500/40 bg-amber-500/10",
  HIGH: "text-orange-400 border-orange-500/40 bg-orange-500/10",
  CRITICAL: "text-red-400 border-red-500/40 bg-red-500/10",
};

// Client-side constant-product exit sim, mirrors src/lib/risk.ts (same math on pool reserve data).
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

  const fmt = (n: number, d = 0) => n.toLocaleString(undefined, { maximumFractionDigits: d });
  const usd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(2)}`);

  const maxVol = data ? Math.max(...data.ohlcv.map((c) => c.v), 1) : 1;

  return (
    <div className="min-h-screen bg-[#0a0e14] text-slate-200">
      <header className="border-b border-white/10 px-6 py-4 max-w-6xl mx-auto flex items-center gap-3">
        <Link href="/" className="text-slate-400 hover:text-white">←</Link>
        <span className="text-xl">🛡️</span>
        <h1 className="font-bold">SENTINEL</h1>
      </header>
      <main className="max-w-6xl mx-auto px-6 py-8">
        {error && <p className="text-red-400">Failed to analyze token: {error}</p>}
        {!data && !error && <p className="text-slate-400 animate-pulse">Gathering CoinGecko signals…</p>}

        {data && (
          <div className="space-y-8">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="flex items-center gap-4">
                {data.token.image_url && <img src={data.token.image_url} alt="" className="w-12 h-12 rounded-full" />}
                <div>
                  <h2 className="text-2xl font-bold">{data.token.name} <span className="text-slate-500 font-normal">({data.token.symbol})</span></h2>
                  <p className="text-xs text-slate-500 font-mono break-all max-w-md">{data.token.address}</p>
                </div>
              </div>
              <div className="flex gap-6 text-sm">
                <Stat label="Price" value={`$${Number(data.token.price_usd).toFixed(6)}`} />
                <Stat label="FDV" value={usd(Number(data.token.fdv_usd || 0))} />
                <Stat label="24h Vol" value={usd(Number(data.token.volume_usd?.h24 || 0))} />
                <Stat label="Liquidity" value={usd(Number(data.token.total_reserve_in_usd || 0))} />
                <Stat label="24h Δ" value={`${Number(data.token.price_change_percentage?.h24 || 0).toFixed(1)}%`} />
              </div>
            </div>

            {/* Risk verdict */}
            <div className="grid md:grid-cols-3 gap-6">
              <div className="md:col-span-1 border border-white/10 rounded-xl p-6 flex flex-col items-center gap-3">
                <div className={`px-4 py-1.5 rounded-full border text-sm font-bold tracking-wide ${LEVEL_STYLE[data.risk.level]}`}>{data.risk.level}</div>
                <div className="text-6xl font-black tabular-nums">{data.risk.score}<span className="text-2xl text-slate-500">/100</span></div>
                <p className="text-xs text-slate-500 text-center">Exit-liquidity fragility score · as of {new Date(data.risk.asOf).toLocaleTimeString()}</p>
                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                  <div className={`h-full ${scoreColor(data.risk.score)}`} style={{ width: `${data.risk.score}%` }} />
                </div>
                <p className="text-xs text-slate-400 text-center">{data.risk.summary}</p>
              </div>

              {/* Exit simulator */}
              <div className="md:col-span-2 border border-white/10 rounded-xl p-6">
                <h3 className="font-semibold mb-1">Exit Liquidity Simulator</h3>
                <p className="text-xs text-slate-500 mb-4">Constant-product math on live CoinGecko pool reserves. Max 15% absorption per pool.</p>
                <div className="flex items-end gap-4 mb-5">
                  <label className="text-sm">
                    <span className="block text-slate-400 mb-1">Tokens to sell</span>
                    <input value={amountStr} onChange={(e) => setAmountStr(e.target.value.replace(/[^\d.]/g, ""))} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 w-56 font-mono text-sm outline-none focus:border-emerald-500/50" />
                  </label>
                  <div className="text-sm pb-2 text-slate-400">≈ <span className="text-slate-200 font-semibold">{usd(Number(amountStr) * price)}</span> at market price</div>
                </div>
                {sim && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <Stat label="Position value" value={usd(sim.positionValueUsd)} />
                    <Stat label="Est. execution value" value={usd(sim.executionValueUsd)} accent />
                    <Stat label="Est. price impact" value={`${sim.avgPriceImpactPct.toFixed(2)}%`} accent />
                    <Stat label="Worst pool impact" value={`${sim.worstPoolImpactPct.toFixed(1)}%`} />
                    <div className="col-span-2 md:col-span-4">
                      <span className={`text-xs font-bold px-3 py-1 rounded-full border ${LEVEL_STYLE[sim.level]}`}>{sim.level} EXIT RISK</span>
                      {sim.unsoldPct > 0.01 && (
                        <p className="text-amber-400 text-xs mt-2">⚠ Only {(100 - sim.unsoldPct).toFixed(0)}% of the position could be routed through {sim.poolsUsed} pool(s) within the 15% absorption cap — the rest has no realistic path out.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Risk timeline */}
            <div className="border border-white/10 rounded-xl p-6">
              <h3 className="font-semibold mb-1">Risk Timeline — last 24h (hourly)</h3>
              <p className="text-xs text-slate-500 mb-4">Volume bars with price line, from the deepest pool&apos;s OHLCV via CoinGecko. Fading volume on a rising price is a fragility signal.</p>
              {data.ohlcv.length > 1 ? (
                <TimelineChart ohlcv={data.ohlcv} maxVol={maxVol} />
              ) : (
                <p className="text-slate-500 text-sm">No OHLCV history available for this pool (too new or too thin).</p>
              )}
            </div>

            {/* Signals / Explainable AI */}
            <div className="border border-white/10 rounded-xl p-6">
              <h3 className="font-semibold mb-1">Signals — every number has a source</h3>
              <p className="text-xs text-slate-500 mb-4">Deterministic scoring. The agent narrates these values; it never invents one.</p>
              <div className="space-y-3">
                {data.risk.signals.map((s) => (
                  <div key={s.key} className="bg-white/[0.03] rounded-lg p-4">
                    <div className="flex items-center justify-between mb-1">
                      <p className="font-medium text-sm">{s.label} <span className="text-slate-500 font-normal">· {s.raw}</span></p>
                      <span className={`text-xs font-bold px-2 py-0.5 rounded ${dangerChip(s.value)}`}>{s.value}/100 danger · weight {s.weight}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mb-2">
                      <div className={`h-full ${scoreColor(s.value)}`} style={{ width: `${s.value}%` }} />
                    </div>
                    <p className="text-xs text-slate-400">{s.detail}</p>
                    <p className="text-[11px] text-slate-600 mt-1">Rule: {s.rule} · Source: <span className="font-mono">{s.source}</span></p>
                  </div>
                ))}
              </div>
            </div>

            {/* Pools + holders */}
            <div className="grid md:grid-cols-2 gap-6">
              <div className="border border-white/10 rounded-xl p-6">
                <h3 className="font-semibold mb-3">Top pools</h3>
                <div className="space-y-2 text-sm">
                  {data.pools.map((p) => (
                    <div key={p.address} className="flex justify-between bg-white/[0.03] rounded px-3 py-2">
                      <span>{p.name}</span>
                      <span className="text-slate-400">{usd(Number(p.reserve_in_usd))} depth · {usd(Number(p.h24_volume_usd))} vol</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="border border-white/10 rounded-xl p-6">
                <h3 className="font-semibold mb-3">Holder concentration</h3>
                {data.holders?.top10Pct != null ? (
                  <div className="space-y-3 text-sm">
                    <p>Top 10 wallets hold <span className="font-bold text-slate-100">{data.holders.top10Pct.toFixed(1)}%</span> of supply.</p>
                    {data.holders.topWallet && (
                      <p className="text-xs text-slate-500 font-mono break-all">Largest wallet: {data.holders.topWallet.address.slice(0, 12)}… ({data.holders.topWallet.pct.toFixed(1)}%)</p>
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
      <footer className="max-w-6xl mx-auto px-6 py-8 text-xs text-slate-600">
        Market data by CoinGecko · Built for the Long Tail: AI Agents hackathon
      </footer>
    </div>
  );
}

const fmt = (n: number, d = 0) => n.toLocaleString(undefined, { maximumFractionDigits: d });
const usd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(2)}`);

function scoreColor(v: number) {
  return v >= 75 ? "bg-red-500" : v >= 55 ? "bg-orange-500" : v >= 35 ? "bg-amber-500" : "bg-emerald-500";
}
function dangerChip(v: number) {
  return v >= 75 ? "bg-red-500/20 text-red-300" : v >= 55 ? "bg-orange-500/20 text-orange-300" : v >= 35 ? "bg-amber-500/20 text-amber-300" : "bg-emerald-500/20 text-emerald-300";
}
function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${accent ? "text-emerald-300" : ""}`}>{value}</p>
    </div>
  );
}

function TimelineChart({ ohlcv, maxVol }: { ohlcv: { t: number; o: number; v: number }[]; maxVol: number }) {
  return (
    <div className="flex items-end gap-[3px] h-32">
      {ohlcv.map((c, i) => (
        <div key={i} className="flex-1 h-full flex items-end group relative min-w-[3px]">
          <div
            className={`w-full rounded-t-sm ${c.v / maxVol > 0.6 ? "bg-red-500/70" : c.v / maxVol > 0.3 ? "bg-amber-500/70" : "bg-slate-500/70"}`}
            style={{ height: `${Math.max((c.v / maxVol) * 100, 2)}%` }}
          />
          <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block whitespace-nowrap bg-black/90 text-[10px] px-2 py-1 rounded border border-white/10 z-10">
            {new Date(c.t * 1000).toLocaleTimeString()} · vol ${fmt(c.v)} · price ${c.o.toPrecision(4)}
          </div>
        </div>
      ))}
    </div>
  );
}
