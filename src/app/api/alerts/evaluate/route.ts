import { NextResponse } from "next/server";
import { evaluateStrategyForAlert } from "@/lib/alerts/engine";
import { fetchCandlesWithCache, MarketDataError } from "@/lib/market-data";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import type { StrategyDefinition } from "@/types/strategy";

/**
 * Evaluates active, backtest-verified alerts against genuine closed market candles.
 */
export async function POST() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data: activeAlerts, error } = await supabase
    .from("alert_configs")
    .select(
      "*, strategy_versions(version_number, timeframe, direction_mode, allowed_sessions, indicators, entry_rules, exit_rules, risk_config)"
    )
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!activeAlerts || activeAlerts.length === 0) {
    return NextResponse.json({
      evaluated: 0,
      emittedCount: 0,
      details: [],
      note: "No active verified alerts configured.",
    });
  }

  const details: Array<{
    alertId: string;
    symbol: string;
    emitted: number;
    status: string;
  }> = [];
  let emittedCount = 0;

  for (const alert of activeAlerts) {
    const ver = alert.strategy_versions as {
      version_number: number;
      timeframe: StrategyDefinition["timeframe"];
      direction_mode: StrategyDefinition["directionMode"];
      allowed_sessions: StrategyDefinition["allowedSessions"];
      indicators: StrategyDefinition["indicators"];
      entry_rules: StrategyDefinition["entryRules"];
      exit_rules: StrategyDefinition["exitRules"];
      risk_config: StrategyDefinition["riskConfig"];
    } | null;

    if (!alert.verified_backtest_id || !ver) {
      details.push({
        alertId: alert.id,
        symbol: alert.symbol,
        emitted: 0,
        status: "Skipped: missing verified backtest or strategy version.",
      });
      continue;
    }

    try {
      const series = await fetchCandlesWithCache({
        symbol: alert.symbol,
        timeframe: alert.timeframe,
        limit: 250,
      });

      const evaluation = evaluateStrategyForAlert({
        symbol: alert.symbol,
        timeframe: alert.timeframe,
        provider: series.provider,
        candles: series.candles,
        requireClosedCandle: Boolean(alert.require_closed_candle),
        verifiedBacktestId: alert.verified_backtest_id,
        definition: {
          timeframe: ver.timeframe,
          directionMode: ver.direction_mode,
          allowedSessions: ver.allowed_sessions,
          indicators: ver.indicators,
          entryRules: ver.entry_rules,
          exitRules: ver.exit_rules,
          riskConfig: ver.risk_config,
        },
      });

      for (const sig of evaluation.emitted) {
        const { error: insErr } = await supabase.from("signal_events").upsert(
          {
            user_id: user.id,
            alert_config_id: alert.id,
            strategy_version_id: alert.strategy_version_id,
            symbol: alert.symbol,
            timeframe: alert.timeframe,
            provider: sig.provider,
            signal_type: sig.signalType,
            direction: sig.direction,
            candle_timestamp: sig.candleTimestamp,
            entry_reference: sig.entryReference,
            stop_loss: sig.stopLoss,
            take_profit: sig.takeProfit,
            risk_reward: sig.riskReward,
            strategy_version_number: ver.version_number,
            indicator_values: sig.indicatorValues,
            reason: sig.reason,
            status: "active",
          },
          { onConflict: "alert_config_id,candle_timestamp,signal_type" }
        );
        if (!insErr) emittedCount += 1;
      }

      const statusNote =
        evaluation.emitted.length > 0
          ? `Emitted ${evaluation.emitted.length} strategy research alert(s)`
          : evaluation.skippedReason ?? "Evaluated — no conditions met";

      await supabase
        .from("alert_configs")
        .update({
          last_evaluated_at: new Date().toISOString(),
          last_status_note: statusNote,
        })
        .eq("id", alert.id)
        .eq("user_id", user.id);

      details.push({
        alertId: alert.id,
        symbol: alert.symbol,
        emitted: evaluation.emitted.length,
        status: statusNote,
      });
    } catch (err) {
      const msg =
        err instanceof MarketDataError || err instanceof Error
          ? err.message
          : "Market data failure";
      await supabase
        .from("alert_configs")
        .update({
          last_evaluated_at: new Date().toISOString(),
          last_status_note: `Halted: ${msg}`,
        })
        .eq("id", alert.id)
        .eq("user_id", user.id);
      details.push({
        alertId: alert.id,
        symbol: alert.symbol,
        emitted: 0,
        status: `Halted: ${msg}`,
      });
    }
  }

  return NextResponse.json({
    evaluated: activeAlerts.length,
    emittedCount,
    details,
    evaluatedAt: new Date().toISOString(),
  });
}
