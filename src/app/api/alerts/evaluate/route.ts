import { NextResponse } from "next/server";
import { generateGroundedAiAnalysis, getAiAssistantConfig } from "@/lib/ai/assistant";
import { evaluateStrategyForAlert } from "@/lib/alerts/engine";
import { fetchCandlesWithCache, MarketDataError } from "@/lib/market-data";
import {
  deliverAlertNotification,
  formatAlertMessage,
  normalizeNotificationSettings,
} from "@/lib/notifications";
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

  const { data: profile } = await supabase
    .from("profiles")
    .select("notification_settings")
    .eq("id", user.id)
    .maybeSingle();

  const notifSettings = normalizeNotificationSettings(profile?.notification_settings);
  const aiConfig = getAiAssistantConfig();

  const details: Array<{
    alertId: string;
    symbol: string;
    emitted: number;
    emailSent: boolean;
    telegramSent: boolean;
    status: string;
  }> = [];
  let emittedCount = 0;
  let emailsSent = 0;
  let telegramSent = 0;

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
        emailSent: false,
        telegramSent: false,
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

      let ruleEmailSent = false;
      let ruleTelegramSent = false;

      for (const sig of evaluation.emitted) {
        const { data: insertedRows, error: insErr } = await supabase
          .from("signal_events")
          .upsert(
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
            {
              onConflict: "alert_config_id,candle_timestamp,signal_type",
              ignoreDuplicates: true,
            }
          )
          .select("id");

        if (!insErr && insertedRows && insertedRows.length > 0) {
          emittedCount += 1;
          const signalId = insertedRows[0].id as string;

          if (
            notifSettings.emailEnabled ||
            (notifSettings.telegramEnabled && notifSettings.telegramChatId)
          ) {
            let aiSummary: string | null = null;
            if (notifSettings.includeAiSummary && aiConfig.configured) {
              try {
                const aiRes = await generateGroundedAiAnalysis({
                  mode: "market_summary",
                  verifiedData: {
                    symbol: alert.symbol,
                    timeframe: alert.timeframe,
                    provider: sig.provider,
                    signalType: sig.signalType,
                    direction: sig.direction,
                    candleTimestamp: sig.candleTimestamp,
                    entryReference: sig.entryReference,
                    stopLoss: sig.stopLoss,
                    takeProfit: sig.takeProfit,
                    riskReward: sig.riskReward,
                    indicatorValues: sig.indicatorValues,
                    reason: sig.reason,
                  },
                  question:
                    "Summarize in 3 short bullet points what happened on this closed candle and key risks.",
                });
                aiSummary = aiRes.report;
              } catch {
                aiSummary = null;
              }
            }

            const message = formatAlertMessage({
              alertName: alert.name,
              symbol: alert.symbol,
              timeframe: alert.timeframe,
              strategyVersionNumber: ver.version_number,
              signal: sig,
              aiSummary,
            });
            const delivery = await deliverAlertNotification({
              userEmail: user.email ?? null,
              settings: notifSettings,
              message,
            });
            if (delivery.emailSent) {
              emailsSent += 1;
              ruleEmailSent = true;
            }
            if (delivery.telegramSent) {
              telegramSent += 1;
              ruleTelegramSent = true;
            }
            await supabase
              .from("signal_events")
              .update({
                notified_email: delivery.emailSent,
                notified_telegram: delivery.telegramSent,
                notification_error:
                  delivery.errors.length > 0 ? delivery.errors.join(" | ") : null,
              })
              .eq("id", signalId)
              .eq("user_id", user.id);
          }
        }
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
        emailSent: ruleEmailSent,
        telegramSent: ruleTelegramSent,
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
        emailSent: false,
        telegramSent: false,
        status: `Halted: ${msg}`,
      });
    }
  }

  return NextResponse.json({
    evaluated: activeAlerts.length,
    emittedCount,
    emailsSent,
    telegramSent,
    details,
    evaluatedAt: new Date().toISOString(),
  });
}
