import { NextResponse } from "next/server";
import { generateGroundedAiAnalysis, getAiAssistantConfig } from "@/lib/ai/assistant";
import { calculateAllIndicators, getLatestIndicatorSnapshot } from "@/lib/indicators";
import { analyzeMarketStructure } from "@/lib/indicators/structure";
import { fetchCandlesWithCache, MarketDataError } from "@/lib/market-data";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { aiAnalysisRequestSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  const aiConfig = getAiAssistantConfig();
  if (!aiConfig.configured) {
    return NextResponse.json(
      {
        error:
          "Optional AI assistant is not configured. Add GEMINI_API_KEY or OPENAI_API_KEY to .env.local.",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = aiAnalysisRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { symbol, timeframe, mode, backtestRunId, question } = parsed.data;
  const { supabase, user } = await getAuthenticatedUser();

  try {
    if (mode === "backtest_review") {
      if (!supabase || !user || !backtestRunId) {
        return NextResponse.json(
          { error: "Sign in and provide a backtestRunId for backtest review." },
          { status: 400 }
        );
      }

      const { data: bt, error } = await supabase
        .from("backtest_runs")
        .select("*")
        .eq("id", backtestRunId)
        .eq("user_id", user.id)
        .single();

      if (error || !bt) {
        return NextResponse.json({ error: "Backtest run not found" }, { status: 404 });
      }

      const result = await generateGroundedAiAnalysis({
        mode: "backtest_review",
        question,
        verifiedData: {
          strategyName: bt.strategy_name_snapshot,
          strategyVersion: bt.strategy_version_snapshot,
          symbol: bt.symbol,
          timeframe: bt.timeframe,
          provider: bt.provider,
          startDate: bt.start_date,
          endDate: bt.end_date,
          candleCount: bt.candle_count,
          assumptions: {
            initialCapital: bt.initial_capital,
            riskPerTradePct: bt.risk_per_trade_pct,
            spreadPips: bt.spread_pips,
            commissionPerLot: bt.commission_per_lot,
            slippagePips: bt.slippage_pips,
            executionAssumption: bt.execution_assumption,
          },
          metrics: bt.metrics,
          missingCandleWarnings: bt.missing_candle_warnings,
        },
      });

      await supabase.from("analysis_records").insert({
        user_id: user.id,
        symbol: bt.symbol,
        timeframe: bt.timeframe,
        provider: bt.provider,
        analysis_type: "backtest_review",
        candle_count: bt.candle_count,
        summary: bt.metrics,
        ai_report: result.report,
        ai_model: `${result.provider}:${result.model}`,
      });

      return NextResponse.json(result);
    }

    // Grounded market summary mode: fetch genuine candles first
    const series = await fetchCandlesWithCache({ symbol, timeframe, limit: 250 });
    const bundle = calculateAllIndicators(series.candles);
    const snapshot = getLatestIndicatorSnapshot(series.candles, bundle);
    const structure = analyzeMarketStructure(symbol, series.candles, bundle, snapshot);
    const lastCandle = series.candles[series.candles.length - 1];

    const verifiedData = {
      symbol,
      timeframe,
      provider: series.provider,
      freshness: series.freshness,
      candleCount: series.candles.length,
      lastCandle,
      indicators: snapshot,
      structure: {
        trend: structure.trend,
        trendStrength: structure.trendStrength,
        trendReasons: structure.trendReasons,
        volatilityRegime: structure.volatilityRegime,
        atrPips: structure.atrPips,
        atrPercentile: structure.atrPercentile,
        breakout: structure.breakout,
        pullback: structure.pullback,
        supportLevels: structure.supportLevels,
        resistanceLevels: structure.resistanceLevels,
      },
      missingCandleWarnings: series.missingCandleWarnings,
    };

    const result = await generateGroundedAiAnalysis({
      mode: "market_summary",
      verifiedData,
      question,
    });

    if (supabase && user) {
      await supabase.from("analysis_records").insert({
        user_id: user.id,
        symbol,
        timeframe,
        provider: series.provider,
        analysis_type: "ai_summary",
        candle_count: series.candles.length,
        last_candle_time: series.lastCandleTime,
        summary: verifiedData.structure,
        ai_report: result.report,
        ai_model: `${result.provider}:${result.model}`,
      });
    }

    return NextResponse.json({
      ...result,
      candleCount: series.candles.length,
      provider: series.provider,
      freshness: series.freshness,
      lastCandleTime: series.lastCandleTime,
    });
  } catch (error) {
    if (error instanceof MarketDataError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.httpStatus }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI analysis failed" },
      { status: 500 }
    );
  }
}
