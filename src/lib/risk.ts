// Risk reasoning engine — fully deterministic. Every signal has a value, a
// threshold rule, and the CoinGecko endpoint it came from. The LLM only
// narrates these numbers; it never invents one.

import { OnchainPool, TokenInfo } from "./cg";

export type RiskLevel = "HEALTHY" | "ELEVATED" | "HIGH" | "CRITICAL";

export interface Signal {
  key: string;
  label: string;
  value: number; // normalized 0..100 danger
  raw: string; // human-readable raw value
  weight: number;
  rule: string;
  source: string; // CoinGecko endpoint
  detail: string;
}

export interface RiskResult {
  score: number; // 0..100
  level: RiskLevel;
  signals: Signal[];
  summary: string;
  asOf: string;
}

export interface ExitEstimate {
  poolsUsed: { address: string; name: string; reserveInUsd: number }[];
  positionTokens: number;
  positionValueUsd: number; // market value at current price
  executionValueUsd: number; // estimated received after slippage across pools
  avgPriceImpactPct: number;
  worstPoolImpactPct: number;
  level: RiskLevel;
  note: string;
}

export function levelFor(score: number): RiskLevel {
  if (score >= 75) return "CRITICAL";
  if (score >= 55) return "HIGH";
  if (score >= 35) return "ELEVATED";
  return "HEALTHY";
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

function sig(
  key: string,
  label: string,
  danger: number,
  raw: string,
  weight: number,
  rule: string,
  source: string,
  detail: string,
): Signal {
  return { key, label, value: Math.round(danger * 100), raw, weight, rule, source, detail };
}

/**
 * Constant-product exit simulation across a token's top pools.
 * Selling N tokens into pool with reserves X (token) / Y (quote usd):
 * received = Y - X*Y/(X+N). We infer token-side reserve from reserve_in_usd
 * and price: X = reserve_in_usd / price_usd, Y = reserve_in_usd (both-side
 * depth approximation, so impact reflects usable one-side depth).
 */
export function simulateExit(
  pools: OnchainPool[],
  token: TokenInfo,
  tokenAmount: number,
): ExitEstimate {
  const price = parseFloat(token.attributes.price_usd) || 0;
  const sym = token.attributes.symbol;
  // Pools come from /tokens/{addr}/pools, so they all contain the token.
  // Filter to pools where the token is the tradeable base leg (by id field if
  // present, else by name match), falling back to all pools.
  let usable = pools
    .map((p) => ({
      address: p.attributes.address,
      name: p.attributes.name,
      reserveInUsd: parseFloat(p.attributes.reserve_in_usd) || 0,
      baseId: p.attributes.base_token_id,
    }))
    .filter((p) => p.reserveInUsd > 1000);
  const matching = usable.filter((p) => p.baseId === token.id || p.name.split(" / ")[0] === sym);
  if (matching.length > 0) usable = matching;
  usable = usable.slice(0, 5);

  const positionValueUsd = tokenAmount * price;
  let remaining = tokenAmount;
  let received = 0;
  let worst = 0;
  const perPool: { address: string; name: string; tokensSold: number; receivedUsd: number; impactPct: number }[] = [];

  // Route greedily: sell into the deepest pool first, respecting 15% max absorption per pool.
  for (const p of usable.sort((a, b) => b.reserveInUsd - a.reserveInUsd)) {
    if (remaining <= 0) break;
    const tokenReserve = p.reserveInUsd / price; // token units
    const cap = tokenReserve * 0.15;
    const sell = Math.min(remaining, cap);
    const X = tokenReserve;
    const Y = p.reserveInUsd; // quote-side depth
    const gross = Y - (X * Y) / (X + sell);
    const impactPct = (1 - gross / (sell * price)) * 100;
    perPool.push({ address: p.address, name: p.name, tokensSold: sell, receivedUsd: gross, impactPct });
    received += gross;
    remaining -= sell;
    worst = Math.max(worst, impactPct);
  }

  const unsoldValue = remaining * price;
  const totalExecution = received + unsoldValue;
  const executionValueUsd = totalExecution;
  const avgPriceImpactPct =
    positionValueUsd > 0 ? (1 - executionValueUsd / positionValueUsd) * 100 : 0;
  const level = levelFor(clamp01(avgPriceImpactPct / 25) * 100);
  return {
    poolsUsed: usable.map((p) => ({ address: p.address, name: p.name, reserveInUsd: p.reserveInUsd })),
    positionTokens: tokenAmount,
    positionValueUsd,
    executionValueUsd,
    avgPriceImpactPct,
    worstPoolImpactPct: worst,
    level,
    note:
      remaining > 0.000001
        ? `Only ~${(100 - (remaining / tokenAmount) * 100).toFixed(1)}% of the position could be routed through top ${perPool.length} pools without exceeding 15% absorption of any single pool's reserve.`
        : `Routed across ${perPool.length} deepest pool(s) using constant-product math on CoinGecko reserve data.`,
  };
}

export interface RiskInputs {
  token: TokenInfo;
  pools: OnchainPool[];
  holders?: { top10Pct: number | null; topWallet: { address: string; pct: number } | null; total: number };
  ohlcv?: { o: number; h: number; l: number; v: number; t: number }[];
}

export function computeRisk(input: RiskInputs): RiskResult {
  const { token, pools } = input;
  const a = token.attributes;
  const signals: Signal[] = [];

  const price = parseFloat(a.price_usd) || 0;
  const fdv = parseFloat(a.fdv_usd || "0") || 0;
  const totalReserve =
    parseFloat(a.total_reserve_in_usd || "0") ||
    pools.reduce((s, p) => s + (parseFloat(p.attributes.reserve_in_usd) || 0), 0);
  const vol24 = parseFloat(a.volume_usd?.h24 || "0") || 0;

  // S1: Liquidity vs market cap ratio
  if (fdv > 0) {
    const ratio = totalReserve / fdv;
    const danger = clamp01(Math.log10(Math.max(ratio, 1e-6) * 1000) / 3); // 0.001->~1, >=1 -> 0
    signals.push(
      sig(
        "liq_ratio",
        "Liquidity / FDV",
        1 - danger,
        `${(ratio * 100).toFixed(2)}%`,
        3,
        "danger rises as pooled liquidity falls below 1% of FDV",
        "/onchain/networks/solana/tokens/{addr} (total_reserve_in_usd, fdv_usd)",
        ratio < 0.01
          ? "Pooled liquidity is a tiny fraction of the token's valuation — exits would move price violently."
          : ratio < 0.05
            ? "Liquidity is thin relative to valuation; large exits face meaningful slippage."
            : "Liquidity pool depth is reasonable relative to valuation.",
      ),
    );
  }

  // S2: absolute depth
  {
    const danger = clamp01(Math.log10(Math.max(totalReserve, 1) / 250000) * -0.5 + 0.5); // $250k -> 0.5
    signals.push(
      sig(
        "depth",
        "Absolute pool depth",
        1 - danger,
        `$${Math.round(totalReserve).toLocaleString()}`,
        2.5,
        "$10k depth -> danger 100, $250k -> 50, $2.5M+ -> ~10",
        "/onchain/.../pools (reserve_in_usd)",
        totalReserve < 50000
          ? "Very shallow pools — even mid-size sells face heavy slippage."
          : totalReserve < 500000
            ? "Moderate depth; positions in the tens of thousands of dollars will move price."
            : "Pool depth offers room for typical position sizes.",
      ),
    );
  }

  // S3: volume churn vs liquidity (washing / hot potato indicator)
  if (totalReserve > 0) {
    const churn = vol24 / totalReserve;
    const danger = clamp01((churn - 0.5) / 4.5); // 5x+ volume/liquidity -> max danger
    signals.push(
      sig(
        "churn",
        "24h Volume / Liquidity",
        danger,
        `${churn.toFixed(2)}x`,
        2,
        "volume far exceeding liquidity suggests churn and fragile depth",
        "/onchain/.../tokens (volume_usd.h24) + pools (reserve_in_usd)",
        churn > 3
          ? "24h volume is a multiple of pool depth — this pattern often precedes liquidity collapse."
          : "Trading volume is proportionate to available liquidity.",
      ),
    );
  }

  // S4: holder concentration
  if (input.holders?.top10Pct != null) {
    const top10 = input.holders.top10Pct;
    const danger = clamp01((top10 - 20) / 70); // 90%+ -> max
    signals.push(
      sig(
        "holders",
        "Top-10 holder concentration",
        danger,
        `${top10.toFixed(1)}%`,
        2.5,
        "20% -> 0 danger, 90%+ -> 100",
        "/onchain/networks/solana/tokens/{addr}/top_holders",
        danger > 0.6
          ? "A small set of wallets controls most supply — coordinated exit risk."
          : "Holder distribution is not alarmingly concentrated.",
      ),
    );
  }

  // S5: activity asymmetry (sellers vs buyers, from pool transactions)
  {
    const txs = pools[0]?.attributes.transactions;
    const t = txs?.h24;
    if (t && t.sellers > 0) {
      const sellShare = t.sells / Math.max(t.sells + t.buys, 1);
      const danger = clamp01((sellShare - 0.45) / 0.4);
      signals.push(
        sig(
          "sell_pressure",
          "Sell-side activity share",
          danger,
          `${(sellShare * 100).toFixed(0)}% sells (${t.sells}/${t.sells + t.buys} tx)`,
          1.5,
          "share of sell transactions in the deepest pool, 45% baseline",
          "/onchain/.../pools (transactions.h24)",
          danger > 0.5 ? "Sell transactions dominate activity in the deepest pool." : "Buy/sell activity is roughly balanced.",
        ),
      );
    }
  }

  // S6: momentum/price shock
  {
    const chg = parseFloat(a.price_change_percentage?.h24 || "0");
    const danger = clamp01((Math.abs(chg) - 15) / 60) * (chg < 0 ? 1 : 0.6);
    signals.push(
      sig(
        "momentum",
        "24h price move",
        danger,
        `${chg >= 0 ? "+" : ""}${chg.toFixed(1)}%`,
        1,
        "large 24h moves raise fragility; crashes weighted heavier",
        "/onchain/.../tokens (price_change_percentage.h24)",
        Math.abs(chg) > 30
          ? "Extreme 24h move — volatility is elevated."
          : "Price movement is within a normal range for this class of token.",
      ),
    );
  }

  // S7: sell-side volume trend from OHLCV (volume fading while price up = classic)
  if (input.ohlcv && input.ohlcv.length >= 12) {
    const half = Math.floor(input.ohlcv.length / 2);
    const recent = input.ohlcv.slice(-half).reduce((s, c) => s + c.v, 0);
    const prior = input.ohlcv.slice(0, half).reduce((s, c) => s + c.v, 0);
    const ratio = prior > 0 ? recent / prior : 1;
    const chg = parseFloat(a.price_change_percentage?.h24 || "0");
    const fadingVolume = ratio < 0.6;
    const danger = clamp01((0.6 - ratio) / 0.6) * (chg > 0 ? 1 : 0.5);
    signals.push(
      sig(
        "volume_trend",
        "Volume trend (recent half vs prior)",
        danger,
        `${(ratio * 100).toFixed(0)}% (recent vs prior half of window)`,
        1.5,
        "falling volume on a rising price = weakening participation",
        `/onchain/networks/solana/pools/{pool}/ohlcv/hour (aggregate=1)`,
        fadingVolume && chg > 0
          ? "Volume is fading while price is still up — a classic late-stage pattern."
          : "Volume trend is not showing the fading-participation pattern.",
      ),
    );
  }

  const totalWeight = signals.reduce((s, x) => s + x.weight, 0) || 1;
  const score = Math.round(signals.reduce((s, x) => s + x.value * x.weight, 0) / totalWeight);
  const level = levelFor(score);

  const worst = [...signals].sort((x, y) => y.value * y.weight - x.value * x.weight)[0];
  const summary = worst
    ? `Primary driver: ${worst.label.toLowerCase()} at ${worst.raw}. ${worst.detail}`
    : "Insufficient data to score this token.";

  return { score, level, signals, summary, asOf: new Date().toISOString() };
}
