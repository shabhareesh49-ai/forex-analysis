import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data: run, error } = await supabase
    .from("backtest_runs")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!run) return NextResponse.json({ error: "Backtest run not found" }, { status: 404 });

  const { data: trades } = await supabase
    .from("backtest_trades")
    .select("*")
    .eq("backtest_run_id", id)
    .eq("user_id", user.id)
    .order("entry_time", { ascending: true });

  return NextResponse.json({
    result: {
      id: run.id,
      strategyId: run.strategy_id,
      strategyVersionId: run.strategy_version_id,
      strategyName: run.strategy_name_snapshot,
      strategyVersionNumber: run.strategy_version_snapshot,
      symbol: run.symbol,
      timeframe: run.timeframe,
      provider: run.provider,
      startDate: run.start_date,
      endDate: run.end_date,
      initialCapital: Number(run.initial_capital),
      riskPerTradePct: Number(run.risk_per_trade_pct),
      spreadPips: Number(run.spread_pips),
      commissionPerLot: Number(run.commission_per_lot),
      slippagePips: Number(run.slippage_pips),
      executionAssumption: run.execution_assumption,
      candleCount: run.candle_count,
      missingCandleWarnings: run.missing_candle_warnings ?? [],
      metrics: run.metrics,
      equityCurve: run.equity_curve ?? [],
      monthlyReturns: run.monthly_returns ?? [],
      trades: (trades ?? []).map((t) => ({
        id: t.id,
        direction: t.direction,
        entryTime: t.entry_time,
        entryTimeUnix: Math.floor(Date.parse(t.entry_time) / 1000),
        entryPrice: Number(t.entry_price),
        exitTime: t.exit_time,
        exitTimeUnix: Math.floor(Date.parse(t.exit_time) / 1000),
        exitPrice: Number(t.exit_price),
        stopLoss: Number(t.stop_loss),
        takeProfit: Number(t.take_profit),
        positionSize: Number(t.position_size),
        riskAmount: Number(t.risk_amount),
        pnl: Number(t.pnl),
        rMultiple: Number(t.r_multiple),
        exitReason: t.exit_reason,
        barsHeld: t.bars_held,
        entryReason: t.entry_reason,
        indicatorSnapshot: t.indicator_snapshot ?? {},
      })),
      isOutOfSample: run.is_out_of_sample,
      walkForwardFold: run.walk_forward_fold,
      sampleWarning:
        (run.metrics?.totalTrades ?? 0) < 30
          ? `Small sample warning: ${run.metrics?.totalTrades ?? 0} trades.`
          : null,
      createdAt: run.created_at,
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { error } = await supabase
    .from("backtest_runs")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: id });
}
