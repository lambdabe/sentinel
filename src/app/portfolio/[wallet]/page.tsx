"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type Row = {
  address: string; name: string; symbol: string; image_url: string | null;
  balance: number; value_usd: number; price_usd: number; change24h: number;
  liquidity: number; volume24h: number; tx24h: number;
  risk: { score: number; level: string; topSignal: string | null };
};
type Data = {
  ok: boolean; error?: string; wallet: string;
  totalValue: number; analyzedValue: number; atRiskValue: number;
  rows: Row[]; shown: number; holdings: number; asOf: string;
};

const LV: Record<string, string> = {
  HEALTHY: "text-emerald-300 bg-emerald-500/10",
  ELEVATED: "text-amber-300 bg-amber-500/10",
  HIGH: "text-orange-300 bg-orange-500/10",
  CRITICAL: "text-red-300 bg-red-500/10",
  UNKNOWN: "text-slate-400 bg-white/5",
};

export default function PortfolioPage() {
  const { wallet } = useParams<{ wallet: string }>() as { wallet: string };
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<"value_usd" | "risk" | "volume24h">("value_usd");

  useEffect(() => {
    setData(null); setError(null);
    fetch(`/api/portfolio/${wallet}`)
      .then((r) => r.json())
      .then((j: Data) => { if (j.ok) setData(j); else setError(j.error || "Failed"); })
      .catch((e) => setError(String(e)));
  }, [wallet]);

  const rows = useMemo(() => {
    if (!data) return [];
    const r = [...data.rows];
    if (sortKey === "risk") r.sort((a, b) => b.risk.score - a.risk.score);
    else if (sortKey === "volume24h") r.sort((a, b) => b.volume24h - a.volume24h);
    else r.sort((a, b) => b.value_usd - a.value_usd);
    return r;
  }, [data, sortKey]);

  const usd = (n: number) =>
    n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(2)}`;

  return (
    <div className="min-h-screen bg-[#0a0c10] text-slate-200 font-[system-ui]">
      <header className="border-b border-white/[0.07] sticky top-0 bg-[#0a0c10]/90 backdrop-blur z-40">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-[5px] bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center text-[11px] font-black text-black">S</span>
            <span className="font-semibold tracking-tight text-sm">SENTINEL</span>
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            <Link href="/" className="px-3 py-1.5 rounded-md text-slate-400 hover:text-white">Scan</Link>
            {data && <span className="px-3 py-1.5 rounded-md text-white font-medium">Portfolio</span>}
            <span className="mx-2 text-white/10">|</span>
            <span className="text-xs font-mono text-slate-500 px-2">{wallet.slice(0, 4)}…{wallet.slice(-4)}</span>
          </nav>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        {error && <p className="text-red-400 text-sm font-mono">{error}</p>}
        {!data && !error && (
          <div className="space-y-4">
            <div className="h-8 w-72 bg-white/5 rounded animate-pulse" />
            <div className="h-32 bg-white/5 rounded animate-pulse" />
          </div>
        )}

        {data && (
          <>
            <div className="flex items-baseline justify-between mb-1">
              <h1 className="text-2xl font-semibold tracking-tight">Portfolio risk</h1>
              <p className="text-xs text-slate-500">as of {new Date(data.asOf).toLocaleTimeString()} · CoinGecko wallet balances</p>
            </div>
            <p className="text-sm text-slate-400 mb-6">
              Exit-liquidity risk for every token in this wallet. {data.holdings.toLocaleString()} holdings found; top {data.shown} by value analyzed.
            </p>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-white/[0.07] border border-white/[0.07] rounded-lg overflow-hidden mb-8">
              <Stat label="Total wallet value" value={usd(data.totalValue)} big />
              <Stat label="Value analyzed" value={usd(data.analyzedValue)} />
              <Stat label="Value at HIGH+ risk" value={usd(data.atRiskValue)} tone={data.atRiskValue > 0 ? "bad" : "good"} />
              <Stat label="Tokens at HIGH+ risk" value={String(rows.filter((r) => r.risk.level === "HIGH" || r.risk.level === "CRITICAL").length)} />
            </div>

            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-white/[0.07]">
                  <th className="py-2.5 font-medium">Token</th>
                  <th className="py-2.5 font-medium text-right">
                    <SortBtn k="value_usd" cur={sortKey} set={setSortKey}>Value</SortBtn>
                  </th>
                  <th className="py-2.5 font-medium text-right">Balance</th>
                  <th className="py-2.5 font-medium text-right">24h Δ</th>
                  <th className="py-2.5 font-medium text-right">
                    <SortBtn k="volume24h" cur={sortKey} set={setSortKey}>24h Volume</SortBtn>
                  </th>
                  <th className="py-2.5 font-medium text-right">Tx 24h</th>
                  <th className="py-2.5 font-medium text-right">Liquidity</th>
                  <th className="py-2.5 font-medium text-right">
                    <SortBtn k="risk" cur={sortKey} set={setSortKey}>Risk</SortBtn>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.address} className="border-b border-white/[0.05] hover:bg-white/[0.03] transition-colors">
                    <td className="py-3">
                      <Link href={`/token/${r.address}`} className="flex items-center gap-3 group">
                        {r.image_url ? <img src={r.image_url} alt="" className="w-7 h-7 rounded-full" /> : <div className="w-7 h-7 rounded-full bg-white/10" />}
                        <div>
                          <p className="font-medium group-hover:text-white">{r.symbol}</p>
                          <p className="text-xs text-slate-500">{r.name}</p>
                        </div>
                      </Link>
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums">{usd(r.value_usd)}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-400">{fmtBal(r.balance)}</td>
                    <td className={`py-3 text-right font-mono tabular-nums ${r.change24h >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.change24h >= 0 ? "+" : ""}{r.change24h.toFixed(1)}%
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums">{usd(r.volume24h)}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-400">{r.tx24h.toLocaleString()}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-400">{usd(r.liquidity)}</td>
                    <td className="py-3 text-right">
                      {r.risk.score >= 0 ? (
                        <div className="flex items-center justify-end gap-2">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${LV[r.risk.level]}`}>{r.risk.level}</span>
                          <span className="font-mono tabular-nums text-slate-300">{r.risk.score}</span>
                        </div>
                      ) : (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded text-slate-500 bg-white/5">—</span>
                      )}
                      {r.risk.topSignal && <p className="text-[10px] text-slate-600 mt-0.5 text-right">driver: {r.risk.topSignal}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {rows.length === 0 && <p className="text-slate-400 text-sm mt-6">No tokens above $100 in this wallet.</p>}
          </>
        )}
      </main>
      <footer className="max-w-6xl mx-auto px-6 py-8 text-xs text-slate-600">
        Market data by <a href="https://www.coingecko.com/en/api" className="hover:text-slate-400">CoinGecko API</a> · Built for the Long Tail: AI Agents hackathon
      </footer>
    </div>
  );
}

function fmtBal(n: number) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

function Stat({ label, value, tone, big }: { label: string; value: string; tone?: "good" | "bad"; big?: boolean }) {
  return (
    <div className="bg-[#0a0c10] px-5 py-4">
      <p className="text-[11px] uppercase tracking-wider text-slate-500 mb-1">{label}</p>
      <p className={`font-semibold tabular-nums ${big ? "text-2xl" : "text-xl"} ${tone === "bad" ? "text-red-300" : tone === "good" ? "text-emerald-300" : "text-white"}`}>{value}</p>
    </div>
  );
}

function SortBtn({ k, cur, set, children }: { k: string; cur: string; set: (k: never) => void; children: React.ReactNode }) {
  return (
    <button onClick={() => set(k as never)} className={`hover:text-slate-300 ${cur === k ? "text-slate-200" : ""}`}>
      {children}{cur === k && " ↓"}
    </button>
  );
}
