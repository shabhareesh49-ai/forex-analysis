import { getInstrumentSpec } from "@/lib/constants/instruments";
import type { InstrumentSymbol, MarketQuote, Timeframe } from "@/types/market";
import { fetchJsonWithRetry } from "../http";
import { normalizeCandles } from "../normalize";
import {
  MarketDataError,
  type FetchCandlesParams,
  type MarketDataProvider,
  type RawCandlesPayload,
} from "../types";

const AV_INTRADAY_INTERVAL: Partial<Record<Timeframe, string>> = {
  "1m": "1min",
  "5m": "5min",
  "15m": "15min",
  "30m": "30min",
  "1h": "60min",
};

export class AlphaVantageProvider implements MarketDataProvider {
  public readonly id = "alpha_vantage" as const;
  public readonly label = "Alpha Vantage";
  private readonly baseUrl = "https://www.alphavantage.co/query";

  private getApiKey(): string {
    return process.env.ALPHA_VANTAGE_API_KEY?.trim() || "";
  }

  public isConfigured(): boolean {
    return this.getApiKey().length > 0;
  }

  private assertConfigured(): string {
    const key = this.getApiKey();
    if (!key) {
      throw new MarketDataError(
        "Alpha Vantage API key is not configured (set ALPHA_VANTAGE_API_KEY in server environment).",
        "NOT_CONFIGURED",
        this.id,
        503,
        false
      );
    }
    return key;
  }

  public async getQuote(symbol: InstrumentSymbol): Promise<MarketQuote> {
    const apiKey = this.assertConfigured();
    const spec = getInstrumentSpec(symbol);

    const url = new URL(this.baseUrl);
    url.searchParams.set("function", "CURRENCY_EXCHANGE_RATE");
    url.searchParams.set("from_currency", spec.base);
    url.searchParams.set("to_currency", spec.quote);
    url.searchParams.set("apikey", apiKey);

    const { data } = await fetchJsonWithRetry<Record<string, unknown>>(url.toString(), {
      provider: this.id,
    });

    if (typeof data["Information"] === "string") {
      throw new MarketDataError(
        data["Information"],
        "RATE_LIMITED",
        this.id,
        429,
        true
      );
    }
    if (typeof data["Error Message"] === "string") {
      throw new MarketDataError(
        data["Error Message"],
        "PROVIDER_ERROR",
        this.id,
        502,
        false
      );
    }

    const rateObj = data["Realtime Currency Exchange Rate"] as Record<string, string> | undefined;
    const price = Number(rateObj?.["5. Exchange Rate"]);
    const bid = Number(rateObj?.["8. Bid Price"]);
    const ask = Number(rateObj?.["9. Ask Price"]);

    if (!rateObj || !Number.isFinite(price) || price <= 0) {
      throw new MarketDataError(
        `Invalid exchange rate response from Alpha Vantage for ${symbol}.`,
        "INVALID_RESPONSE",
        this.id,
        502,
        false
      );
    }

    const nowIso = new Date().toISOString();
    const tsRaw = rateObj["6. Last Refreshed"];
    const tsParsed = tsRaw ? Date.parse(`${tsRaw.replace(" ", "T")}Z`) : NaN;

    return {
      symbol,
      price,
      bid: Number.isFinite(bid) && bid > 0 ? bid : null,
      ask: Number.isFinite(ask) && ask > 0 ? ask : null,
      change: null,
      changePercent: null,
      high24h: null,
      low24h: null,
      timestamp: Number.isNaN(tsParsed) ? nowIso : new Date(tsParsed).toISOString(),
      provider: this.id,
      freshness: "delayed",
      fetchedAt: nowIso,
    };
  }

  public async getCandles(params: FetchCandlesParams): Promise<RawCandlesPayload> {
    const apiKey = this.assertConfigured();
    const spec = getInstrumentSpec(params.symbol);

    const url = new URL(this.baseUrl);
    url.searchParams.set("from_symbol", spec.base);
    url.searchParams.set("to_symbol", spec.quote);
    url.searchParams.set("outputsize", params.limit > 100 ? "full" : "compact");
    url.searchParams.set("apikey", apiKey);

    let seriesKey: string;
    if (params.timeframe === "1d") {
      url.searchParams.set("function", "FX_DAILY");
      seriesKey = "Time Series FX (Daily)";
    } else if (params.timeframe === "1w") {
      url.searchParams.set("function", "FX_WEEKLY");
      seriesKey = "Time Series FX (Weekly)";
    } else if (params.timeframe === "4h") {
      throw new MarketDataError(
        "Alpha Vantage does not natively provide 4h FX candles. Use Twelve Data or OANDA v20 for 4h data.",
        "UNSUPPORTED_ENDPOINT",
        this.id,
        400,
        false
      );
    } else {
      const interval = AV_INTRADAY_INTERVAL[params.timeframe];
      if (!interval) {
        throw new MarketDataError(
          `Unsupported Alpha Vantage timeframe: ${params.timeframe}.`,
          "UNSUPPORTED_ENDPOINT",
          this.id,
          400,
          false
        );
      }
      url.searchParams.set("function", "FX_INTRADAY");
      url.searchParams.set("interval", interval);
      seriesKey = `Time Series FX (${interval})`;
    }

    const { data } = await fetchJsonWithRetry<Record<string, unknown>>(url.toString(), {
      provider: this.id,
    });

    if (typeof data["Information"] === "string") {
      throw new MarketDataError(
        data["Information"],
        data["Information"].toLowerCase().includes("premium")
          ? "UNSUPPORTED_ENDPOINT"
          : "RATE_LIMITED",
        this.id,
        data["Information"].toLowerCase().includes("premium") ? 402 : 429,
        false
      );
    }

    if (typeof data["Error Message"] === "string") {
      throw new MarketDataError(
        data["Error Message"],
        "PROVIDER_ERROR",
        this.id,
        502,
        false
      );
    }

    const series = data[seriesKey] as Record<string, Record<string, string>> | undefined;
    if (!series || Object.keys(series).length === 0) {
      throw new MarketDataError(
        `No historical candles returned by Alpha Vantage for ${params.symbol} (${params.timeframe}).`,
        "NO_DATA",
        this.id,
        404,
        false
      );
    }

    const mapped = Object.entries(series).map(([datetime, bar]) => ({
      datetime,
      open: bar["1. open"],
      high: bar["2. high"],
      low: bar["3. low"],
      close: bar["4. close"],
      volume: null,
    }));

    const { candles, hasVolume } = normalizeCandles(mapped, params.timeframe);
    const sliced = candles.slice(-Math.min(params.limit, 5000));

    return {
      provider: this.id,
      freshness: "historical",
      candles: sliced,
      hasVolume,
    };
  }
}
