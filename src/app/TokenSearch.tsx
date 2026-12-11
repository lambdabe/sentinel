"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function TokenSearch() {
  const [addr, setAddr] = useState("");
  const router = useRouter();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const v = addr.trim();
        if (v.length >= 32) router.push(`/token/${v}`);
      }}
      className="flex gap-2 max-w-xl"
    >
      <input
        value={addr}
        onChange={(e) => setAddr(e.target.value)}
        placeholder="Paste a Solana token mint address…"
        className="flex-1 bg-white/5 border border-white/10 rounded-lg px-4 py-2.5 text-sm outline-none focus:border-emerald-500/50 font-mono"
      />
      <button className="bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold px-5 py-2.5 rounded-lg">
        Scan
      </button>
    </form>
  );
}
