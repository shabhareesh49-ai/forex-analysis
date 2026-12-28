export const SUPPORTED_INSTRUMENTS = [
  "EUR/USD",
  "GBP/USD",
  "USD/JPY",
  "AUD/USD",
  "USD/CAD",
  "USD/CHF",
  "NZD/USD",
  "XAU/USD",
] as const;

export type InstrumentSymbol = (typeof SUPPORTED_INSTRUMENTS)[number];

export const SUPPORTED_TIMEFRAMES = [
  "1m",
  "5m",
  "15m",
  "30m",
  "1h",
  "4h",
  "1d",
  "1w",
] as const;

export type Timeframe = (typeof SUPPORTED_TIMEFRAMES)[number];

export const MARKET_DATA_PROVIDERS = [
  "twelve_data",
  "oanda",
  "alpha_vantage",
] as const;

export type MarketDataProviderId = (typeof MARKET_DATA_PROVIDERS)[number];

export type DataFreshness = "realtime" | "delayed" | "historical" | "cached";

export interface Candle {
  time: number; // Unix timestamp in seconds (UTC), open time of candle
  openTimeIso: string; // ISO-8601 UTC string
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  isClosed: boolean;
}

export interface MarketQuote {
  symbol: InstrumentSymbol;
  price: number;
  bid: number | null;
  ask: number | null;
  change: number | null;
  changePercent: number | null;
  high24h: number | null;
  low24h: number | null;
  timestamp: string; // ISO UTC
  provider: MarketDataProviderId;
  freshness: DataFreshness;
  fetchedAt: string; // ISO UTC
}

export interface CandleSeriesResult {
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  provider: MarketDataProviderId;
  freshness: DataFreshness;
  candles: Candle[];
  fetchedAt: string;
  lastCandleTime: string | null;
  missingCandleWarnings: string[];
  hasVolume: boolean;
}

export interface ProviderMetadata {
  id: MarketDataProviderId;
  label: string;
  configured: boolean;
  supportsIntradayFree: boolean;
  supportsVolume: boolean;
  rateLimitNote: string;
  historicalNote: string;
  pricingNote: string;
  personalUseNote: string;
  requiredEnvVars: string[];
}

export interface InstrumentSpec {
  symbol: InstrumentSymbol;
  base: string;
  quote: string;
  assetClass: "forex" | "metal";
  description: string;
  pricePrecision: number;
  pipSize: number;
  contractSize: number; // 1 standard lot in base units (100,000 FX, 100 oz XAU)
}
