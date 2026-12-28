import type {
  Candle,
  DataFreshness,
  InstrumentSymbol,
  MarketDataProviderId,
  MarketQuote,
  Timeframe,
} from "@/types/market";

export type MarketDataErrorCode =
  | "NOT_CONFIGURED"
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "UNSUPPORTED_ENDPOINT"
  | "INVALID_RESPONSE"
  | "NO_DATA"
  | "NETWORK_ERROR"
  | "PROVIDER_ERROR";

export class MarketDataError extends Error {
  public readonly code: MarketDataErrorCode;
  public readonly provider: MarketDataProviderId;
  public readonly httpStatus: number;
  public readonly retryable: boolean;

  constructor(
    message: string,
    code: MarketDataErrorCode,
    provider: MarketDataProviderId,
    httpStatus = 502,
    retryable = false
  ) {
    super(message);
    this.name = "MarketDataError";
    this.code = code;
    this.provider = provider;
    this.httpStatus = httpStatus;
    this.retryable = retryable;
  }
}

export interface FetchCandlesParams {
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  limit: number;
  startDate?: string;
  endDate?: string;
}

export interface RawCandlesPayload {
  provider: MarketDataProviderId;
  freshness: DataFreshness;
  candles: Candle[];
  hasVolume: boolean;
  rateLimitRemaining?: number | null;
}

export interface MarketDataProvider {
  readonly id: MarketDataProviderId;
  readonly label: string;
  isConfigured(): boolean;
  getQuote(symbol: InstrumentSymbol): Promise<MarketQuote>;
  getCandles(params: FetchCandlesParams): Promise<RawCandlesPayload>;
}
