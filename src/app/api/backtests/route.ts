import { NextResponse } from "next/server";
import { runHistoricalBacktest } from "@/lib/backtest/engine";
import { fetchCandlesWithCache, MarketDataError } from "@/lib/market-data";
import {
  createExampleStrategyDefinition,
  EXAMPLE_RESEARCH_STRATEGY_NAME,
} from "@/lib/strategy/engine";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { backtestRequestSchema } from "@/lib/validation/schemas";
import type { StrategyDefinition } from "@/types/strategy";

export async function GET() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("backtest_runs")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    runs: (data ?? []).map((row) => ({
      id: row.id,
      strategyId: row.strategy_id,
      strategyVersionId: row.strategy_version_id,
      strategyName: row.strategy_name_snapshot,
      strategyVersionNumber: row.strategy_version_snapshot,
      symbol: row.symbol,
      timeframe: row.timeframe,
      provider: row.provider,
      startDate: row.start_date,
      endDate: row.end_date,
      initialCapital: Number(row.initial_capital),
      riskPerTradePct: Number(row.risk_per_trade_pct),
      spreadPips: Number(row.spread_pips),
      commissionPerLot: Number(row.commission_per_lot),
      slippagePips: Number(row.slippage_pips),
      executionAssumption: row.execution_assumption,
      candleCount: row.candle_count,
      missingCandleWarnings: row.missing_candle_warnings ?? [],
      metrics: row.metrics,
      equityCurve: row.equity_curve ?? [],
      monthlyReturns: row.monthly_returns ?? [],
      isOutOfSample: row.is_out_of_sample,
      walkForwardFold: row.walk_forward_fold,
      status: row.status,
      createdAt: row.created_at,
    })),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = backtestRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const req = parsed.data;
  const { supabase, user } = await getAuthenticatedUser();

  let definition: StrategyDefinition = req.definition ?? createExampleStrategyDefinition();
  let strategyName = req.strategyName ?? EXAMPLE_RESEARCH_STRATEGY_NAME;
  let strategyVersionNumber = req.strategyVersionNumber ?? 1;
  let resolvedStrategyId: string | undefined = req.strategyId;
  let resolvedVersionId: string | undefined = req.strategyVersionId;

  // If user requested a saved strategy version, load it securely with ownership check
  if (req.strategyVersionId) {
    if (!supabase || !user) {
      return NextResponse.json(
        { error: "Authentication required to backtest a saved strategy version." },
        { status: 401 }
      );
    }

    const { data: ver, error: vErr } = await supabase
      .from("strategy_versions")
      .select("*, strategies(name)")
      .eq("id", req.strategyVersionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (vErr || !ver) {
      return NextResponse.json({ error: "Strategy version not found" }, { status: 404 });
    }

    resolvedStrategyId = ver.strategy_id;
    resolvedVersionId = ver.id;
    strategyVersionNumber = ver.version_number;
    strategyName =
      (ver.strategies as { name?: string } | null)?.name ?? strategyName;
    definition = {
      timeframe: ver.timeframe,
      directionMode: ver.direction_mode,
      allowedSessions: ver.allowed_sessions,
      indicators: ver.indicators,
      entryRules: ver.entry_rules,
      exitRules: ver.exit_rules,
      riskConfig: ver.risk_config,
    };
  }

  // Strictly fetch genuine historical candles — never invent candles
  let series;
  try {
    series = await fetchCandlesWithCache({
      symbol: req.symbol,
      timeframe: req.timeframe,
      limit: req.limit,
      providerId: req.provider,
      startDate: req.startDate,
      endDate: req.endDate,
    });
  } catch (error) {
    if (error instanceof MarketDataError) {
      return NextResponse.json(
        { error: error.message, code: error.code, provider: error.provider },
        { status: error.httpStatus }
      );
    }
    return NextResponse.json(
      { error: "Failed to retrieve historical candles for backtesting." },
      { status: 500 }
    );
  }

  try {
    const result = runHistoricalBacktest({
      candles: series.candles,
      provider: series.provider,
      definition,
      config: {
        strategyId: resolvedStrategyId,
        strategyVersionId: resolvedVersionId,
        strategyName,
        strategyVersionNumber,
        symbol: req.symbol,
        timeframe: req.timeframe,
        provider: series.provider,
        startDate: req.startDate,
        endDate: req.endDate,
        initialCapital: req.initialCapital,
        riskPerTradePct: req.riskPerTradePct,
        spreadPips: req.spreadPips,
        commissionPerLot: req.commissionPerLot,
        slippagePips: req.slippagePips,
        executionAssumption: req.executionAssumption,
        outOfSampleSplitPct: req.outOfSampleSplitPct,
        walkForwardFolds: req.walkForwardFolds,
      },
    });

    let persisted = false;
    if (supabase && user) {
      const { data: inserted, error: insErr } = await supabase
        .from("backtest_runs")
        .insert({
          id: result.id,
          user_id: user.id,
          strategy_id: result.strategyId,
          strategy_version_id: result.strategyVersionId,
          strategy_name_snapshot: result.strategyName,
          strategy_version_snapshot: result.strategyVersionNumber,
          symbol: result.symbol,
          timeframe: result.timeframe,
          provider: result.provider,
          start_date: result.startDate,
          end_date: result.endDate,
          initial_capital: result.initialCapital,
          risk_per_trade_pct: result.riskPerTradePct,
          spread_pips: result.spreadPips,
          commission_per_lot: result.commissionPerLot,
          slippage_pips: result.slippagePips,
          execution_assumption: result.executionAssumption,
          candle_count: result.candleCount,
          missing_candle_warnings: result.missingCandleWarnings,
          metrics: result.metrics,
          equity_curve: result.equityCurve.slice(-1000),
          monthly_returns: result.monthlyReturns,
          is_out_of_sample: false,
          status: "completed",
        })
        .select("id")
        .single();

      if (!insErr && inserted && result.trades.length > 0) {
        const tradeRows = result.trades.map((t) => ({
          id: t.id,
          backtest_run_id: inserted.id,
          user_id: user.id,
          direction: t.direction,
          entry_time: t.entryTime,
          entry_price: t.entryPrice,
          exit_time: t.exitTime,
          exit_price: t.exitPrice,
          stop_loss: t.stopLoss,
          take_profit: t.takeProfit,
          position_size: t.positionSize,
          risk_amount: t.riskAmount,
          pnl: t.pnl,
          r_multiple: t.rMultiple,
          exit_reason: t.exitReason,
          bars_held: t.barsHeld,
          entry_reason: t.entryReason,
          indicator_snapshot: t.indicatorSnapshot,
        }));
        await supabase.from("backtest_trades").insert(tradeRows);
        persisted = true;
      } else if (!insErr && inserted) {
        persisted = true;
      }
    }

    return NextResponse.json({
      result,
      candles: series.candles,
      freshness: series.freshness,
      persisted,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Backtest simulation failed." },
      { status: 400 }
    );
  }
}
