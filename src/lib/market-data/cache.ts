import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type {
  Candle,
  InstrumentSymbol,
  MarketDataProviderId,
  MarketQuote,
  Timeframe,
} from "@/types/market";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  storedAt: string;
}

const memoryQuoteCache = new Map<string, CacheEntry<MarketQuote>>();
const memoryCandleCache = new Map<string, CacheEntry<Candle[]>>();

export function getCachedQuote(key: string): { quote: MarketQuote; storedAt: string } | null {
  const entry = memoryQuoteCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryQuoteCache.delete(key);
    return null;
  }
  return { quote: entry.value, storedAt: entry.storedAt };
}

export function setCachedQuote(key: string, quote: MarketQuote, ttlMs = 20_000) {
  memoryQuoteCache.set(key, {
    value: quote,
    expiresAt: Date.now() + ttlMs,
    storedAt: new Date().toISOString(),
  });
}

export function getCachedCandlesMemory(
  key: string
): { candles: Candle[]; storedAt: string } | null {
  const entry = memoryCandleCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCandleCache.delete(key);
    return null;
  }
  return { candles: entry.value, storedAt: entry.storedAt };
}

export function setCachedCandlesMemory(key: string, candles: Candle[], ttlMs = 60_000) {
  memoryCandleCache.set(key, {
    value: candles,
    expiresAt: Date.now() + ttlMs,
    storedAt: new Date().toISOString(),
  });
}

export async function readCandlesFromDb(params: {
  provider: MarketDataProviderId;
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  limit: number;
  startDate?: string;
  endDate?: string;
}): Promise<{ candles: Candle[]; fetchedAt: string | null }> {
  const supabase = createSupabaseServiceClient();
  if (!supabase) return { candles: [], fetchedAt: null };

  let query = supabase
    .from("market_candles")
    .select("open_time, open, high, low, close, volume, is_closed, fetched_at")
    .eq("provider", params.provider)
    .eq("symbol", params.symbol)
    .eq("timeframe", params.timeframe)
    .order("open_time", { ascending: false })
    .limit(Math.min(params.limit, 5000));

  if (params.startDate) {
    query = query.gte("open_time", params.startDate);
  }
  if (params.endDate) {
    query = query.lte("open_time", params.endDate);
  }

  const { data, error } = await query;
  if (error || !data || data.length === 0) {
    return { candles: [], fetchedAt: null };
  }

  const latestFetchedAt = data[0]?.fetched_at ?? null;
  const candles: Candle[] = data
    .reverse()
    .map((row) => ({
      time: Math.floor(Date.parse(row.open_time) / 1000),
      openTimeIso: new Date(row.open_time).toISOString(),
      open: Number(row.open),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      volume: row.volume === null ? null : Number(row.volume),
      isClosed: Boolean(row.is_closed),
    }));

  return { candles, fetchedAt: latestFetchedAt };
}

export async function persistCandlesToDb(params: {
  provider: MarketDataProviderId;
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  candles: Candle[];
  freshness: "realtime" | "delayed" | "historical" | "cached";
}): Promise<void> {
  const supabase = createSupabaseServiceClient();
  if (!supabase || params.candles.length === 0) return;

  const nowIso = new Date().toISOString();
  const rows = params.candles.map((c) => ({
    provider: params.provider,
    symbol: params.symbol,
    timeframe: params.timeframe,
    open_time: c.openTimeIso,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
    volume: c.volume,
    is_closed: c.isClosed,
    data_freshness: params.freshness,
    fetched_at: nowIso,
  }));

  // Batch upserts in chunks of 500 to avoid oversized payloads
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    await supabase.from("market_candles").upsert(chunk, {
      onConflict: "provider,symbol,timeframe,open_time",
    });
  }
}

export async function logProviderSync(params: {
  provider: MarketDataProviderId;
  symbol: string;
  timeframe: string;
  status: "success" | "error" | "rate_limited" | "partial";
  candlesFetched: number;
  lastCandleTime?: string | null;
  errorMessage?: string | null;
  rateLimitRemaining?: number | null;
}): Promise<void> {
  const supabase = createSupabaseServiceClient();
  if (!supabase) return;

  await supabase.from("provider_sync_log").insert({
    provider: params.provider,
    symbol: params.symbol,
    timeframe: params.timeframe,
    status: params.status,
    candles_fetched: params.candlesFetched,
    last_candle_time: params.lastCandleTime ?? null,
    error_message: params.errorMessage ?? null,
    rate_limit_remaining: params.rateLimitRemaining ?? null,
  });
}
