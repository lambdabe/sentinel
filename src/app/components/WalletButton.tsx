"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Provider = {
  publicKey?: { toString(): string };
  connect: () => Promise<void>;
};

function getProviders(): { name: string; icon: string; get: () => Provider | undefined }[] {
  const w = window as unknown as Record<string, unknown>;
  const phantom = (w.phantom as { solana?: Provider })?.solana ?? (w.solana as Provider | undefined);
  const solflare = w.solflare as Provider | undefined;
  const backpack = (w.backpack as { solana?: Provider })?.solana;
  return [
    { name: "Phantom", icon: "👻", get: () => phantom },
    { name: "Solflare", icon: "🔥", get: () => solflare },
    { name: "Backpack", icon: "🎒", get: () => backpack },
  ].filter((p) => p.get());
}

export default function WalletButton({ dark = true }: { dark?: boolean }) {
  const [addr, setAddr] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const router = useRouter();

  useEffect(() => {
    setAddr(localStorage.getItem("sentinel_wallet"));
  }, []);

  const short = addr ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : null;

  return (
    <div className="relative">
      {addr ? (
        <button
          onClick={() => router.push(`/portfolio/${addr}`)}
          className={`text-xs font-semibold px-3.5 py-2 rounded-md border transition-colors ${
            dark ? "border-white/15 hover:border-white/40 text-slate-200" : "border-slate-300 text-slate-700"
          }`}
        >
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-2 align-middle" />
          {short}
          <span className="text-slate-500 ml-2">Portfolio →</span>
        </button>
      ) : (
        <button
          onClick={() => setMenu(!menu)}
          className={`text-xs font-semibold px-3.5 py-2 rounded-md border transition-colors ${
            dark ? "border-white/15 hover:border-white/40 text-slate-200" : "border-slate-300 text-slate-700"
          }`}
        >
          Connect Wallet
        </button>
      )}
      {menu && !addr && (
        <div className="absolute right-0 mt-2 w-48 bg-[#111820] border border-white/10 rounded-lg shadow-2xl z-50 py-1">
          {getProviders().map((p) => (
            <button
              key={p.name}
              onClick={async () => {
                try {
                  const prov = p.get()!;
                  await prov.connect();
                  const a = prov.publicKey?.toString();
                  if (a) {
                    localStorage.setItem("sentinel_wallet", a);
                    setAddr(a);
                    router.push(`/portfolio/${a}`);
                  }
                } catch (e) {
                  console.error(e);
                }
                setMenu(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-slate-300 hover:bg-white/5 text-left"
            >
              <span>{p.icon}</span> {p.name}
            </button>
          ))}
          <button
            onClick={() => setMenu(false)}
            className="w-full px-3 py-2 text-xs text-slate-500 hover:text-slate-300 text-left border-t border-white/5"
          >
            Wallet not listed? Portfolio works with any address — use Scan.
          </button>
        </div>
      )}
    </div>
  );
}
