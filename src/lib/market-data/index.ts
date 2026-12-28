import { TIMEFRAME_SECONDS } from "@/lib/constants/instruments";
import type {
  CandleSeriesResult,
  InstrumentSymbol,
  MarketDataProviderId,
  MarketQuote,
  ProviderMetadata,
  Timeframe,
} from "@/types/market";
import {
  getCachedCandlesMemory,
  getCachedQuote,
  logProviderSync,
  persistCandlesToDb,
  readCandlesFromDb,
  setCachedCandlesMemory,
  setCachedQuote,
} from "./cache";
import { detectMissingCandleWarnings } from "./normalize";
import { AlphaVantageProvider } from "./providers/alpha-vantage";
import { OandaProvider } from "./providers/oanda";
import { TwelveDataProvider } from "./providers/twelve-data";
import { MarketDataError, type MarketDataProvider } from "./types";

const providers: Record<MarketDataProviderId, MarketDataProvider> = {
  twelve_data: new TwelveDataProvider(),
  oanda: new OandaProvider(),
  alpha_vantage: new AlphaVantageProvider(),
};

export function getActiveProviderId(): MarketDataProviderId {
  const configuredEnv = process.env.MARKET_DATA_PROVIDER?.trim();
  if (
    configuredEnv === "twelve_data" ||
    configuredEnv === "oanda" ||
    configuredEnv === "alpha_vantage"
  ) {
    return configuredEnv;
  }
  return "twelve_data";
}

export function getProvider(id?: MarketDataProviderId): MarketDataProvider {
  const target = id ?? getActiveProviderId();
  return providers[target];
}

export function getProviderMetadataList(): ProviderMetadata[] {
  return [
    {
      id: "twelve_data",
      label: "Twelve Data",
      configured: providers.twelve_data.isConfigured(),
      supportsIntradayFree: true,
      supportsVolume: false,
      rateLimitNote: "Basic free tier: 8 credits/min, 800 credits/day",
      historicalNote: "Up to 5,000 points per request (1m to 1w)",
      pricingNote: "$0/mo Basic plan available; paid plans lift daily cap",
      personalUseNote: "Basic free plan is restricted to personal/non-commercial evaluation",
      requiredEnvVars: ["TWELVE_DATA_API_KEY"],
    },
    {
      id: "oanda",
      label: "OANDA v20",
      configured: providers.oanda.isConfigured(),
      supportsIntradayFree: true,
      supportsVolume: true,
      rateLimitNote: "120 req/sec per IP; max 2 new TCP connections/sec",
      historicalNote: "Up to 5,000 candles per request (depth back to 2005)",
      pricingNote: "Free practice account available via OANDA developer portal",
      personalUseNote: "Practice environment suited for personal Forex & XAU/USD research",
      requiredEnvVars: ["OANDA_API_KEY", "OANDA_ACCOUNT_ID", "OANDA_ENVIRONMENT"],
    },
    {
      id: "alpha_vantage",
      label: "Alpha Vantage",
      configured: providers.alpha_vantage.isConfigured(),
      supportsIntradayFree: false,
      supportsVolume: false,
      rateLimitNote: "Free tier: 25 requests/day",
      historicalNote: "Daily/weekly FX free; FX_INTRADAY requires paid tier",
      pricingNote: "$0/mo daily FX; intraday starts at $49.99/mo",
      personalUseNote: "Personal, non-commercial use on free tier",
      requiredEnvVars: ["ALPHA_VANTAGE_API_KEY"],
    },
  ];
}

export async function fetchQuoteWithCache(
  symbol: InstrumentSymbol,
  providerId?: MarketDataProviderId
): Promise<MarketQuote> {
  const provider = getProvider(providerId);
  if (!provider.isConfigured()) {
    throw new MarketDataError(
      `Market data provider "${provider.label}" is not configured. Add the required server-side API credentials in .env.local.`,
      "NOT_CONFIGURED",
      provider.id,
      503,
      false
    );
  }

  const cacheKey = `${provider.id}:${symbol}`;
  const cached = getCachedQuote(cacheKey);
  if (cached) {
    return {
      ...cached.quote,
      freshness: "cached",
    };
  }

  const quote = await provider.getQuote(symbol);
  setCachedQuote(cacheKey, quote, 20_000);
  return quote;
}

const inFlightCandleRequests = new Map<string, Promise<CandleSeriesResult>>();

function getMemoryTtlMs(timeframe: Timeframe): number {
  switch (timeframe) {
    case "1m":
      return 30_000;
    case "5m":
      return 60_000;
    case "15m":
      return 120_000;
    case "30m":
    case "1h":
    case "4h":
      return 300_000;
    case "1d":
    case "1w":
      return 900_000;
  }
}

export async function fetchCandlesWithCache(params: {
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  limit?: number;
  providerId?: MarketDataProviderId;
  startDate?: string;
  endDate?: string;
  forceRefresh?: boolean;
}): Promise<CandleSeriesResult> {
  const provider = getProvider(params.providerId);
  const limit = Math.min(Math.max(params.limit ?? 300, 10), 5000);
  // Shared cache key ignores limit so smaller requests (e.g. 250/300) reuse cached 400-bar series
  const baseCacheKey = `${provider.id}:${params.symbol}:${params.timeframe}:${params.startDate ?? ""}:${params.endDate ?? ""}`;

  // 1. Check in-memory cache (honestly marked as "cached")
  if (!params.forceRefresh) {
    const mem = getCachedCandlesMemory(baseCacheKey);
    if (mem && mem.candles.length >= Math.min(limit, mem.candles.length) && mem.candles.length >= limit) {
      const sliced = mem.candles.slice(-limit);
      return {
        symbol: params.symbol,
        timeframe: params.timeframe,
        provider: provider.id,
        freshness: "cached",
        candles: sliced,
        fetchedAt: mem.storedAt,
        lastCandleTime: sliced[sliced.length - 1]?.openTimeIso ?? null,
        missingCandleWarnings: detectMissingCandleWarnings(sliced, params.timeframe),
        hasVolume: sliced.some((c) => c.volume !== null && c.volume > 0),
      };
    }
  }

  // 2. Deduplicate concurrent in-flight requests to avoid burning duplicate API credits
  const inFlightKey = `${baseCacheKey}:${limit}`;
  const existingPromise = !params.forceRefresh ? inFlightCandleRequests.get(inFlightKey) : undefined;
  if (existingPromise) {
    return existingPromise;
  }

  // 2. Check PostgreSQL candle store when provider is not forced to refresh
  if (!params.forceRefresh) {
    const dbResult = await readCandlesFromDb({
      provider: provider.id,
      symbol: params.symbol,
      timeframe: params.timeframe,
      limit,
      startDate: params.startDate,
      endDate: params.endDate,
    });

    if (dbResult.candles.length > 0) {
      const lastBarMs = Date.parse(dbResult.candles[dbResult.candles.length - 1].openTimeIso);
      const tfMs = TIMEFRAME_SECONDS[params.timeframe] * 1000;
      const isFreshEnough = Date.now() - lastBarMs < tfMs * 1.5;

      // Return DB cache if we have enough bars and either provider isn't configured or data is fresh
      if (
        (dbResult.candles.length >= Math.min(limit, 100) && isFreshEnough) ||
        !provider.isConfigured()
      ) {
        return {
          symbol: params.symbol,
          timeframe: params.timeframe,
          provider: provider.id,
          freshness: "cached",
          candles: dbResult.candles,
          fetchedAt: dbResult.fetchedAt ?? new Date().toISOString(),
          lastCandleTime: dbResult.candles[dbResult.candles.length - 1]?.openTimeIso ?? null,
          missingCandleWarnings: detectMissingCandleWarnings(
            dbResult.candles,
            params.timeframe
          ),
          hasVolume: dbResult.candles.some((c) => c.volume !== null && c.volume > 0),
        };
      }
    }
  }

  // 3. Fetch directly from genuine upstream market data provider
  if (!provider.isConfigured()) {
    throw new MarketDataError(
      `Market data provider "${provider.label}" is not configured. Set ${getProviderMetadataList()
        .find((p) => p.id === provider.id)
        ?.requiredEnvVars.join(", ")} in .env.local.`,
      "NOT_CONFIGURED",
      provider.id,
      503,
      false
    );
  }

  const fetchPromise = (async (): Promise<CandleSeriesResult> => {
    try {
      // Request at least 400 bars on standard un-ranged fetches so Dashboard, Chart Analysis, and Analysis API share one cache entry
      const upstreamLimit = !params.startDate && !params.endDate ? Math.max(limit, 400) : limit;
      const raw = await provider.getCandles({
        symbol: params.symbol,
        timeframe: params.timeframe,
        limit: upstreamLimit,
        startDate: params.startDate,
        endDate: params.endDate,
      });

      const fetchedAt = new Date().toISOString();
      const sliced = raw.candles.slice(-limit);
      const lastCandleTime = sliced[sliced.length - 1]?.openTimeIso ?? null;

      setCachedCandlesMemory(baseCacheKey, raw.candles, getMemoryTtlMs(params.timeframe));
      // Persist asynchronously without blocking response
      void persistCandlesToDb({
        provider: provider.id,
        symbol: params.symbol,
        timeframe: params.timeframe,
        candles: raw.candles,
        freshness: raw.freshness,
      });
      void logProviderSync({
        provider: provider.id,
        symbol: params.symbol,
        timeframe: params.timeframe,
        status: "success",
        candlesFetched: raw.candles.length,
        lastCandleTime: raw.candles[raw.candles.length - 1]?.openTimeIso ?? null,
        rateLimitRemaining: raw.rateLimitRemaining ?? null,
      });

      return {
        symbol: params.symbol,
        timeframe: params.timeframe,
        provider: provider.id,
        freshness: raw.freshness,
        candles: sliced,
        fetchedAt,
        lastCandleTime,
        missingCandleWarnings: detectMissingCandleWarnings(sliced, params.timeframe),
        hasVolume: sliced.some((c) => c.volume !== null && c.volume > 0),
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Unknown provider error";
      const status =
        error instanceof MarketDataError && error.code === "RATE_LIMITED"
          ? "rate_limited"
          : "error";
      void logProviderSync({
        provider: provider.id,
        symbol: params.symbol,
        timeframe: params.timeframe,
        status,
        candlesFetched: 0,
        errorMessage: errMsg,
      });
      throw error;
    } finally {
      inFlightCandleRequests.delete(inFlightKey);
    }
  })();

  inFlightCandleRequests.set(inFlightKey, fetchPromise);
  return fetchPromise;
}

export { MarketDataError };
