import type { InstrumentSymbol, MarketQuote, Timeframe } from "@/types/market";
import { fetchJsonWithRetry } from "../http";
import { normalizeCandles } from "../normalize";
import {
  MarketDataError,
  type FetchCandlesParams,
  type MarketDataProvider,
  type RawCandlesPayload,
} from "../types";

const TWELVE_DATA_INTERVAL_MAP: Record<Timeframe, string> = {
  "1m": "1min",
  "5m": "5min",
  "15m": "15min",
  "30m": "30min",
  "1h": "1h",
  "4h": "4h",
  "1d": "1day",
  "1w": "1week",
};

interface TwelveDataPriceResponse {
  price?: string;
  status?: string;
  code?: number;
  message?: string;
}

interface TwelveDataTimeSeriesResponse {
  meta?: {
    symbol?: string;
    interval?: string;
    currency_base?: string;
    currency_quote?: string;
    exchange_timezone?: string;
  };
  values?: Array<{
    datetime: string;
    open: string;
    high: string;
    low: string;
    close: string;
    volume?: string;
  }>;
  status?: string;
  code?: number;
  message?: string;
}

export class TwelveDataProvider implements MarketDataProvider {
  public readonly id = "twelve_data" as const;
  public readonly label = "Twelve Data";
  private readonly baseUrl = "https://api.twelvedata.com";

  private getApiKey(): string {
    return process.env.TWELVE_DATA_API_KEY?.trim() || "";
  }

  public isConfigured(): boolean {
    return this.getApiKey().length > 0;
  }

  private assertConfigured(): string {
    const key = this.getApiKey();
    if (!key) {
      throw new MarketDataError(
        "Twelve Data API key is not configured (set TWELVE_DATA_API_KEY in server environment).",
        "NOT_CONFIGURED",
        this.id,
        503,
        false
      );
    }
    return key;
  }

  private handleApiError(code?: number, message?: string) {
    if (code === 429) {
      throw new MarketDataError(
        message || "Twelve Data credit rate limit reached.",
        "RATE_LIMITED",
        this.id,
        429,
        true
      );
    }
    if (code === 401 || code === 403) {
      throw new MarketDataError(
        message || "Invalid Twelve Data API key.",
        "UNAUTHORIZED",
        this.id,
        401,
        false
      );
    }
    throw new MarketDataError(
      message || "Twelve Data returned an error response.",
      "PROVIDER_ERROR",
      this.id,
      502,
      false
    );
  }

  public async getQuote(symbol: InstrumentSymbol): Promise<MarketQuote> {
    const apiKey = this.assertConfigured();
    const url = new URL(`${this.baseUrl}/price`);
    url.searchParams.set("symbol", symbol);
    url.searchParams.set("apikey", apiKey);

    const { data } = await fetchJsonWithRetry<TwelveDataPriceResponse>(url.toString(), {
      provider: this.id,
    });

    if (data.status === "error") {
      this.handleApiError(data.code, data.message);
    }

    const price = Number(data.price);
    if (!Number.isFinite(price) || price <= 0) {
      throw new MarketDataError(
        `Invalid price payload from Twelve Data for ${symbol}.`,
        "INVALID_RESPONSE",
        this.id,
        502,
        false
      );
    }

    const nowIso = new Date().toISOString();
    // Twelve Data Basic plan spot FX price is treated conservatively as delayed
    // because sub-second tick streaming is not guaranteed on free polling.
    return {
      symbol,
      price,
      bid: null,
      ask: null,
      change: null,
      changePercent: null,
      high24h: null,
      low24h: null,
      timestamp: nowIso,
      provider: this.id,
      freshness: "delayed",
      fetchedAt: nowIso,
    };
  }

  public async getCandles(params: FetchCandlesParams): Promise<RawCandlesPayload> {
    const apiKey = this.assertConfigured();
    const interval = TWELVE_DATA_INTERVAL_MAP[params.timeframe];
    const outputSize = Math.min(Math.max(params.limit, 1), 5000);

    const url = new URL(`${this.baseUrl}/time_series`);
    url.searchParams.set("symbol", params.symbol);
    url.searchParams.set("interval", interval);
    url.searchParams.set("outputsize", String(outputSize));
    url.searchParams.set("timezone", "UTC");
    url.searchParams.set("order", "ASC");
    if (params.startDate) {
      url.searchParams.set("start_date", params.startDate.slice(0, 19).replace("T", " "));
    }
    if (params.endDate) {
      url.searchParams.set("end_date", params.endDate.slice(0, 19).replace("T", " "));
    }
    url.searchParams.set("apikey", apiKey);

    const { data, headers } = await fetchJsonWithRetry<TwelveDataTimeSeriesResponse>(
      url.toString(),
      { provider: this.id }
    );

    if (data.status === "error") {
      this.handleApiError(data.code, data.message);
    }

    if (!Array.isArray(data.values) || data.values.length === 0) {
      throw new MarketDataError(
        `No historical candles returned by Twelve Data for ${params.symbol} (${params.timeframe}).`,
        "NO_DATA",
        this.id,
        404,
        false
      );
    }

    const { candles, hasVolume } = normalizeCandles(data.values, params.timeframe);
    if (candles.length === 0) {
      throw new MarketDataError(
        `All candles returned by Twelve Data failed OHLC validation for ${params.symbol}.`,
        "INVALID_RESPONSE",
        this.id,
        502,
        false
      );
    }

    const remainingRaw = headers.get("api-credits-left");
    const rateLimitRemaining = remainingRaw ? Number(remainingRaw) : null;

    return {
      provider: this.id,
      freshness: "historical",
      candles,
      hasVolume,
      rateLimitRemaining: Number.isFinite(rateLimitRemaining) ? rateLimitRemaining : null,
    };
  }
}
