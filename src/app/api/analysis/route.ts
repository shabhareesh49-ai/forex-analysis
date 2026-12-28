import { NextResponse } from "next/server";
import { calculateAllIndicators, getLatestIndicatorSnapshot } from "@/lib/indicators";
import { analyzeMarketStructure } from "@/lib/indicators/structure";
import { fetchCandlesWithCache, MarketDataError } from "@/lib/market-data";
import { instrumentSchema, timeframeSchema } from "@/lib/validation/schemas";
import type { Timeframe } from "@/types/market";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbolRes = instrumentSchema.safeParse(searchParams.get("symbol") ?? "EUR/USD");
  if (!symbolRes.success) {
    return NextResponse.json({ error: "Unsupported instrument symbol" }, { status: 400 });
  }

  const tfRes = timeframeSchema.safeParse(searchParams.get("timeframe") ?? "1h");
  if (!tfRes.success) {
    return NextResponse.json({ error: "Unsupported timeframe" }, { status: 400 });
  }

  const includeMtf = searchParams.get("mtf") === "true";

  try {
    const series = await fetchCandlesWithCache({
      symbol: symbolRes.data,
      timeframe: tfRes.data,
      limit: 400,
    });

    const bundle = calculateAllIndicators(series.candles);
    const snapshot = getLatestIndicatorSnapshot(series.candles, bundle);
    const structure = analyzeMarketStructure(
      symbolRes.data,
      series.candles,
      bundle,
      snapshot
    );

    const mtfTrends: Array<{
      timeframe: Timeframe;
      trend: string;
      trendStrength: string;
      candleCount: number;
      error?: string;
    }> = [];

    if (includeMtf) {
      const mtfFrames: Timeframe[] = ["15m", "1h", "4h", "1d"];
      for (const tf of mtfFrames) {
        if (tf === tfRes.data) {
          mtfTrends.push({
            timeframe: tf,
            trend: structure.trend,
            trendStrength: structure.trendStrength,
            candleCount: series.candles.length,
          });
          continue;
        }
        try {
          const tfSeries = await fetchCandlesWithCache({
            symbol: symbolRes.data,
            timeframe: tf,
            limit: 220,
          });
          const tfBundle = calculateAllIndicators(tfSeries.candles);
          const tfSnap = getLatestIndicatorSnapshot(tfSeries.candles, tfBundle);
          const tfStruct = analyzeMarketStructure(
            symbolRes.data,
            tfSeries.candles,
            tfBundle,
            tfSnap
          );
          mtfTrends.push({
            timeframe: tf,
            trend: tfStruct.trend,
            trendStrength: tfStruct.trendStrength,
            candleCount: tfSeries.candles.length,
          });
        } catch (err) {
          mtfTrends.push({
            timeframe: tf,
            trend: "unavailable",
            trendStrength: "unknown",
            candleCount: 0,
            error: err instanceof Error ? err.message : "Unavailable",
          });
        }
      }
    }

    return NextResponse.json({
      symbol: symbolRes.data,
      timeframe: tfRes.data,
      provider: series.provider,
      freshness: series.freshness,
      fetchedAt: series.fetchedAt,
      lastCandleTime: series.lastCandleTime,
      candleCount: series.candles.length,
      hasVolume: series.hasVolume,
      missingCandleWarnings: series.missingCandleWarnings,
      snapshot,
      structure,
      mtfTrends,
      series: {
        times: series.candles.map((c) => c.time),
        ema9: bundle.ema9,
        ema20: bundle.ema20,
        ema50: bundle.ema50,
        ema200: bundle.ema200,
        sma20: bundle.sma20,
        bbUpper: bundle.bollinger.upper,
        bbMiddle: bundle.bollinger.middle,
        bbLower: bundle.bollinger.lower,
        vwap: bundle.vwap,
        rsi14: bundle.rsi14,
        macdLine: bundle.macd.line,
        macdSignal: bundle.macd.signal,
        macdHistogram: bundle.macd.histogram,
      },
    });
  } catch (error) {
    if (error instanceof MarketDataError) {
      return NextResponse.json(
        { error: error.message, code: error.code, provider: error.provider },
        { status: error.httpStatus }
      );
    }
    return NextResponse.json(
      { error: "Unexpected error running technical analysis" },
      { status: 500 }
    );
  }
}
