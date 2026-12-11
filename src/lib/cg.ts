// CoinGecko Pro API client. All numbers in SENTINEL come from here — nothing fabricated.
const BASE = "https://pro-api.coingecko.com/api/v3";

const HEADERS: Record<string, string> = {
  accept: "application/json",
};
if (process.env.COINGECKO_API_KEY) {
  HEADERS["x-cg-pro-api-key"] = process.env.COINGECKO_API_KEY;
}

export async function cg<T = unknown>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  const res = await fetch(url.toString(), { headers: HEADERS });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`CoinGecko ${res.status} on ${path}: ${body.slice(0, 300)}`);
  }
  return res.json() as Promise<T>;
}

export const SOLANA = "solana";
export const WSOL = "So11111111111111111111111111111111111111112";

export interface OnchainPool {
  id: string;
  type: string;
  attributes: {
    name: string;
    address: string;
    pool_created_at: string;
    base_token_price_usd: string;
    quote_token_price_usd: string;
    base_token_price_native_currency: string;
    reserve_in_usd: string;
    h24_volume_usd: string;
    h24_tx_count: string;
    h24_buy_sell_ratio?: string | number;
    price_change_percentage?: Record<string, string>;
    transactions?: Record<string, { buys: number; sells: number; buyers: number; sellers: number }>;
    volume_usd?: Record<string, string>;
    base_token_id?: string;
    quote_token_id?: string;
  };
  relationships?: Record<string, unknown>;
  meta?: unknown;
}

export interface TokenInfo {
  id: string;
  type: string;
  attributes: {
    coingecko_coin_id: string | null;
    symbol: string;
    name: string;
    image_url: string | null;
    decimals?: number;
    price_usd: string;
    fdv_usd: string | null;
    market_cap_usd: string | null;
    total_reserve_in_usd: string | null;
    volume_usd: Record<string, string>;
    price_change_percentage: Record<string, string>;
    address: string;
  };
}

export async function getToken(address: string, network = SOLANA): Promise<TokenInfo> {
  const r = await cg<{ data: TokenInfo }>(`/onchain/networks/${network}/tokens/${address}`);
  return r.data;
}

export async function getTopPoolsForToken(address: string, network = SOLANA): Promise<OnchainPool[]> {
  const r = await cg<{ data: OnchainPool[] }>(`/onchain/networks/${network}/tokens/${address}/pools`, { page: 1 });
  return r.data || [];
}

export async function getTopHolders(address: string, network = SOLANA) {
  return cg<{ data: { attributes: { last_updated_at: string; holders: { rank: number; address: string; label: string | null; percentage: string; value: string }[] } } }>(
    `/onchain/networks/${network}/tokens/${address}/top_holders`,
  );
}

export async function getTrendingPools(): Promise<OnchainPool[]> {
  const r = await cg<{ data: OnchainPool[] }>(`/onchain/networks/${SOLANA}/pools`, { page: 1, sort: "h24_volume_usd_desc" });
  return r.data || [];
}

export async function getMegafilterPools(params: Record<string, string | number> = {}): Promise<OnchainPool[]> {
  const r = await cg<{ data: OnchainPool[] }>(`/onchain/pools/megafilter`, { networks: SOLANA, page: 1, ...params });
  return r.data || [];
}

export async function getTrendingCoins() {
  return cg<{ coins: { item: { id: string; name: string; symbol: string; data: { price: string; price_change_percentage_24h: { usd: number }; total_volume: string } } } }>(
    "/search/trending",
  );
}

export async function getOHLCV(poolAddress: string, timeframe = "hour", days = 1) {
  const r = await cg<{ data: { id: string; attributes: { ohlcv_list: [number, string, string, string, string, string][] } } }>(
    `/onchain/networks/${SOLANA}/pools/${poolAddress}/ohlcv/${timeframe}`,
    { aggregate: 1, limit: days * 24 },
  );
  return r.data?.attributes?.ohlcv_list ?? [];
}

export async function getPoolDetail(poolId: string): Promise<OnchainPool> {
  const r = await cg<{ data: OnchainPool }>(`/onchain/networks/${SOLANA}/pools/${poolId}`);
  return r.data;
}
