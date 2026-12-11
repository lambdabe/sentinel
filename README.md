# SENTINEL — The Autonomous Rug & Liquidity Risk Agent

> Don't ask whether a token is safe. Ask how quickly you can get out when everyone else does.

SENTINEL scores Solana tokens on **exit-liquidity fragility**: given live CoinGecko onchain data, it computes a deterministic 0–100 risk score, simulates how much of a position could actually be sold before it moves the market, and shows every signal with its source endpoint, rule, and raw value.

**Track:** Long Tail — AI Agents with Coingecko Data

## What it does

1. **Market intelligence** — price, FDV, market cap, 24h volume, price change from CoinGecko (`/onchain/networks/solana/tokens/{address}`).
2. **Liquidity intelligence** — pool depth (`reserve_in_usd`), per-pool volume, buy/sell transaction split from the pools endpoints.
3. **Wallet intelligence** — top-holder concentration via `/onchain/networks/solana/tokens/{address}/top_holders`.
4. **Risk reasoning engine** — 7 weighted, deterministic signals (liquidity/FDV ratio, absolute depth, volume-vs-liquidity churn, holder concentration, sell-side activity share, price shock, fading volume on rising price from OHLCV) combined into a score: HEALTHY / ELEVATED / HIGH / CRITICAL.
5. **Exit Liquidity Simulator** — constant-product (x·y=k) math over the token's deepest pools, with a 15%-absorption cap per pool: enter a token amount and see estimated execution value, price impact, worst-pool impact, and how much of the position has no realistic path out.

## Explainable by construction

No LLM invents numbers. Every signal ships with:
- the raw value (e.g. `Liquidity / FDV · 0.80%`)
- the scoring rule (e.g. `danger rises as pooled liquidity falls below 1% of FDV`)
- the exact CoinGecko endpoint it came from

## How Coingecko API is used (core of the product)

| Feature | Endpoints |
|---|---|
| Dashboard pool list | `GET /onchain/networks/solana/pools` |
| Token market data | `GET /onchain/networks/solana/tokens/{address}` |
| Liquidity & depth | `GET /onchain/networks/solana/tokens/{address}/pools` |
| Holder concentration | `GET /onchain/networks/solana/tokens/{address}/top_holders` |
| Volume-trend signal | `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` |
| Long-tail discovery | `GET /onchain/pools/megafilter?networks=solana` |
| Portfolio risk | `GET /onchain/wallets/{wallet}/balances?networks=solana` |

Every page displays "Market data by CoinGecko" attribution.

## How Solana is used

SENTINEL is built for **Solana long-tail tokens**: all onchain analysis runs on the `solana` network (SPL token mint addresses as input, Raydium/Orca/Solana DEX pools, Solana wallet holders).

**Wallet connect:** users connect Phantom, Solflare or Backpack directly in the browser. The Portfolio dashboard reads the wallet's live token balances via CoinGecko (`GET /onchain/wallets/{wallet}/balances?networks=solana`), runs the full risk engine on each token, and shows total value, value at HIGH+ risk, and a sortable per-token table (value, balance, 24h change, volume, transactions, liquidity, risk score). Any address can also be scanned without connecting.

## Run it

```bash
npm install
cp .env.example .env.local   # add your CoinGecko Pro API key
npm run dev                  # http://localhost:3000
```

`.env.local`:
```
COINGECKO_API_KEY=your_key   # never commit real keys
```

## Screenshots

| | |
|---|---|
| ![Dashboard](screenshots/home.png) | ![Token analysis](screenshots/token-full.png) |
| ![Portfolio risk](screenshots/portfolio.png) | |

---
Market data by [CoinGecko](https://www.coingecko.com/en/api) · Built for the Long Tail: AI Agents with Coingecko Data hackathon (Dec 2026).
