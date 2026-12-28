import type { InstrumentSpec, InstrumentSymbol, Timeframe } from "@/types/market";

export const INSTRUMENT_SPECS: Record<InstrumentSymbol, InstrumentSpec> = {
  "EUR/USD": {
    symbol: "EUR/USD",
    base: "EUR",
    quote: "USD",
    assetClass: "forex",
    description: "Euro / US Dollar",
    pricePrecision: 5,
    pipSize: 0.0001,
    contractSize: 100000,
  },
  "GBP/USD": {
    symbol: "GBP/USD",
    base: "GBP",
    quote: "USD",
    assetClass: "forex",
    description: "British Pound / US Dollar",
    pricePrecision: 5,
    pipSize: 0.0001,
    contractSize: 100000,
  },
  "USD/JPY": {
    symbol: "USD/JPY",
    base: "USD",
    quote: "JPY",
    assetClass: "forex",
    description: "US Dollar / Japanese Yen",
    pricePrecision: 3,
    pipSize: 0.01,
    contractSize: 100000,
  },
  "AUD/USD": {
    symbol: "AUD/USD",
    base: "AUD",
    quote: "USD",
    assetClass: "forex",
    description: "Australian Dollar / US Dollar",
    pricePrecision: 5,
    pipSize: 0.0001,
    contractSize: 100000,
  },
  "USD/CAD": {
    symbol: "USD/CAD",
    base: "USD",
    quote: "CAD",
    assetClass: "forex",
    description: "US Dollar / Canadian Dollar",
    pricePrecision: 5,
    pipSize: 0.0001,
    contractSize: 100000,
  },
  "USD/CHF": {
    symbol: "USD/CHF",
    base: "USD",
    quote: "CHF",
    assetClass: "forex",
    description: "US Dollar / Swiss Franc",
    pricePrecision: 5,
    pipSize: 0.0001,
    contractSize: 100000,
  },
  "NZD/USD": {
    symbol: "NZD/USD",
    base: "NZD",
    quote: "USD",
    assetClass: "forex",
    description: "New Zealand Dollar / US Dollar",
    pricePrecision: 5,
    pipSize: 0.0001,
    contractSize: 100000,
  },
  "XAU/USD": {
    symbol: "XAU/USD",
    base: "XAU",
    quote: "USD",
    assetClass: "metal",
    description: "Gold Spot / US Dollar",
    pricePrecision: 2,
    pipSize: 0.1,
    contractSize: 100,
  },
};

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
  "1w": 604800,
};

export const TIMEFRAME_LABELS: Record<Timeframe, string> = {
  "1m": "1M",
  "5m": "5M",
  "15m": "15M",
  "30m": "30M",
  "1h": "1H",
  "4h": "4H",
  "1d": "1D",
  "1w": "1W",
};

export const PROVIDER_LABELS: Record<string, string> = {
  twelve_data: "Twelve Data",
  oanda: "OANDA v20",
  alpha_vantage: "Alpha Vantage",
};

export function getInstrumentSpec(symbol: InstrumentSymbol): InstrumentSpec {
  return INSTRUMENT_SPECS[symbol];
}

export function formatInstrumentPrice(value: number | null | undefined, symbol: InstrumentSymbol): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(INSTRUMENT_SPECS[symbol].pricePrecision);
}
