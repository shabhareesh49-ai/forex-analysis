import type { InstrumentSymbol, MarketQuote, Timeframe } from "@/types/market";
import { fetchJsonWithRetry } from "../http";
import { normalizeCandles } from "../normalize";
import {
  MarketDataError,
  type FetchCandlesParams,
  type MarketDataProvider,
  type RawCandlesPayload,
} from "../types";

const OANDA_GRANULARITY_MAP: Record<Timeframe, string> = {
  "1m": "M1",
  "5m": "M5",
  "15m": "M15",
  "30m": "M30",
  "1h": "H1",
  "4h": "H4",
  "1d": "D",
  "1w": "W",
};

function toOandaInstrument(symbol: InstrumentSymbol): string {
  return symbol.replace("/", "_");
}

interface OandaPricingResponse {
  prices?: Array<{
    instrument: string;
    time: string;
    bids?: Array<{ price: string }>;
    asks?: Array<{ price: string }>;
    closeoutBid?: string;
    closeoutAsk?: string;
  }>;
}

interface OandaCandlesResponse {
  instrument?: string;
  granularity?: string;
  candles?: Array<{
    complete: boolean;
    volume: number;
    time: string;
    mid?: { o: string; h: string; l: string; c: string };
  }>;
}

export class OandaProvider implements MarketDataProvider {
  public readonly id = "oanda" as const;
  public readonly label = "OANDA v20";

  private getConfig() {
    const apiKey = process.env.OANDA_API_KEY?.trim() || "";
    const accountId = process.env.OANDA_ACCOUNT_ID?.trim() || "";
    const env = process.env.OANDA_ENVIRONMENT?.trim() === "live" ? "live" : "practice";
    const baseUrl =
      env === "live"
        ? "https://api-fxtrade.oanda.com"
        : "https://api-fxpractice.oanda.com";
    return { apiKey, accountId, env, baseUrl };
  }

  public isConfigured(): boolean {
    const { apiKey, accountId } = this.getConfig();
    return Boolean(apiKey && accountId);
  }

  private assertConfigured() {
    const cfg = this.getConfig();
    if (!cfg.apiKey || !cfg.accountId) {
      throw new MarketDataError(
        "OANDA v20 credentials are not configured (set OANDA_API_KEY and OANDA_ACCOUNT_ID in server environment).",
        "NOT_CONFIGURED",
        this.id,
        503,
        false
      );
    }
    return cfg;
  }

  public async getQuote(symbol: InstrumentSymbol): Promise<MarketQuote> {
    const cfg = this.assertConfigured();
    const instrument = toOandaInstrument(symbol);
    const url = new URL(`${cfg.baseUrl}/v3/accounts/${encodeURIComponent(cfg.accountId)}/pricing`);
    url.searchParams.set("instruments", instrument);

    const { data } = await fetchJsonWithRetry<OandaPricingResponse>(url.toString(), {
      provider: this.id,
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
      },
    });

    const entry = data.prices?.[0];
    const bid = Number(entry?.bids?.[0]?.price ?? entry?.closeoutBid);
    const ask = Number(entry?.asks?.[0]?.price ?? entry?.closeoutAsk);

    if (!entry || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) {
      throw new MarketDataError(
        `Invalid pricing payload from OANDA v20 for ${symbol}.`,
        "INVALID_RESPONSE",
        this.id,
        502,
        false
      );
    }

    const nowIso = new Date().toISOString();
    const quoteTime = new Date(entry.time);
    const ageSeconds = Number.isNaN(quoteTime.getTime())
      ? 999
      : (Date.now() - quoteTime.getTime()) / 1000;

    return {
      symbol,
      price: (bid + ask) / 2,
      bid,
      ask,
      change: null,
      changePercent: null,
      high24h: null,
      low24h: null,
      timestamp: Number.isNaN(quoteTime.getTime()) ? nowIso : quoteTime.toISOString(),
      provider: this.id,
      freshness: ageSeconds <= 15 ? "realtime" : "delayed",
      fetchedAt: nowIso,
    };
  }

  public async getCandles(params: FetchCandlesParams): Promise<RawCandlesPayload> {
    const cfg = this.assertConfigured();
    const instrument = toOandaInstrument(params.symbol);
    const granularity = OANDA_GRANULARITY_MAP[params.timeframe];

    const url = new URL(`${cfg.baseUrl}/v3/instruments/${instrument}/candles`);
    url.searchParams.set("granularity", granularity);
    url.searchParams.set("price", "M");

    if (params.startDate && params.endDate) {
      url.searchParams.set("from", new Date(params.startDate).toISOString());
      url.searchParams.set("to", new Date(params.endDate).toISOString());
    } else {
      url.searchParams.set("count", String(Math.min(Math.max(params.limit, 1), 5000)));
    }

    const { data } = await fetchJsonWithRetry<OandaCandlesResponse>(url.toString(), {
      provider: this.id,
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
      },
    });

    if (!Array.isArray(data.candles) || data.candles.length === 0) {
      throw new MarketDataError(
        `No historical candles returned by OANDA v20 for ${params.symbol} (${params.timeframe}).`,
        "NO_DATA",
        this.id,
        404,
        false
      );
    }

    const mapped = data.candles
      .filter((c) => c.mid)
      .map((c) => ({
        datetime: c.time,
        open: c.mid!.o,
        high: c.mid!.h,
        low: c.mid!.l,
        close: c.mid!.c,
        volume: c.volume,
        isClosed: c.complete,
      }));

    const { candles, hasVolume } = normalizeCandles(mapped, params.timeframe);
    if (candles.length === 0) {
      throw new MarketDataError(
        `All candles returned by OANDA v20 failed OHLC validation for ${params.symbol}.`,
        "INVALID_RESPONSE",
        this.id,
        502,
        false
      );
    }

    return {
      provider: this.id,
      freshness: "historical",
      candles,
      hasVolume,
    };
  }
}
