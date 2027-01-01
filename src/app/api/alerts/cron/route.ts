import { NextResponse } from "next/server";
import { generateGroundedAiAnalysis, getAiAssistantConfig } from "@/lib/ai/assistant";
import { evaluateStrategyForAlert } from "@/lib/alerts/engine";
import { fetchCandlesWithCache, MarketDataError } from "@/lib/market-data";
import {
  deliverAlertNotification,
  formatAlertMessage,
  normalizeNotificationSettings,
} from "@/lib/notifications";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { StrategyDefinition } from "@/types/strategy";

/**
 * Scheduled closed-candle evaluator protected by CRON_SECRET.
 * Evaluates active, backtest-verified alert rules privately per user and delivers
 * NEW signals ONLY to each rule's owner (when opted in via Email/Telegram).
 */
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!cronSecret || !token || token !== cronSecret) {
    return NextResponse.json(
      { error: "Unauthorized: valid CRON_SECRET Bearer token required" },
      { status: 401 }
    );
  }

  const serviceClient = createSupabaseServiceClient();
  if (!serviceClient) {
    return NextResponse.json(
      { error: "Supabase service role key is required for scheduled alert evaluation" },
      { status: 503 }
    );
  }

  const { data: activeAlerts, error } = await serviceClient
    .from("alert_configs")
    .select(
      "*, strategy_versions(version_number, timeframe, direction_mode, allowed_sessions, indicators, entry_rules, exit_rules, risk_config)"
    )
    .eq("is_active", true);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!activeAlerts || activeAlerts.length === 0) {
    return NextResponse.json({
      evaluated: 0,
      newSignals: 0,
      emailsSent: 0,
      telegramSent: 0,
      note: "No active verified alerts found.",
    });
  }

  // Cache owner email + notification preferences per user_id for this run
  const uniqueUserIds = Array.from(new Set(activeAlerts.map((a) => a.user_id as string)));
  const ownerMap = new Map<
    string,
    { email: string | null; settings: ReturnType<typeof normalizeNotificationSettings> }
  >();

  await Promise.all(
    uniqueUserIds.map(async (uid) => {
      const [{ data: authData }, { data: profile }] = await Promise.all([
        serviceClient.auth.admin.getUserById(uid),
        serviceClient
          .from("profiles")
          .select("notification_settings")
          .eq("id", uid)
          .maybeSingle(),
      ]);
      ownerMap.set(uid, {
        email: authData?.user?.email ?? null,
        settings: normalizeNotificationSettings(profile?.notification_settings),
      });
    })
  );

  const aiConfig = getAiAssistantConfig();
  let newSignals = 0;
  let emailsSent = 0;
  let telegramSent = 0;
  const details: Array<{
    alertId: string;
    symbol: string;
    timeframe: string;
    newSignals: number;
    emailSent: boolean;
    telegramSent: boolean;
    status: string;
  }> = [];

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
        timeframe: alert.timeframe,
        newSignals: 0,
        emailSent: false,
        telegramSent: false,
        status: "Skipped: missing verified backtest or strategy version.",
      });
      continue;
    }

    try {
      // Cache shared across all users watching the same pair+timeframe (saves API quota!)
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

      const owner = ownerMap.get(alert.user_id);
      let ruleNewCount = 0;
      let ruleEmailSent = false;
      let ruleTelegramSent = false;

      for (const sig of evaluation.emitted) {
        // Insert strictly if new (ignoreDuplicates guarantees no duplicate spam for same closed candle)
        const { data: insertedRows, error: insErr } = await serviceClient
          .from("signal_events")
          .upsert(
            {
              user_id: alert.user_id,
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

        if (insErr || !insertedRows || insertedRows.length === 0) {
          // Already emitted previously — skip sending duplicate notifications
          continue;
        }

        const signalId = insertedRows[0].id as string;
        ruleNewCount += 1;
        newSignals += 1;

        if (
          owner &&
          (owner.settings.emailEnabled ||
            (owner.settings.telegramEnabled && owner.settings.telegramChatId))
        ) {
          let aiSummary: string | null = null;
          if (owner.settings.includeAiSummary && aiConfig.configured) {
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
            userEmail: owner.email,
            settings: owner.settings,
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

          await serviceClient
            .from("signal_events")
            .update({
              notified_email: delivery.emailSent,
              notified_telegram: delivery.telegramSent,
              notification_error:
                delivery.errors.length > 0 ? delivery.errors.join(" | ") : null,
            })
            .eq("id", signalId);
        }
      }

      const statusNote =
        ruleNewCount > 0
          ? `Emitted ${ruleNewCount} new closed-candle alert(s)`
          : evaluation.emitted.length > 0
            ? "Already alerted on latest closed candle"
            : evaluation.skippedReason ?? "Evaluated — no conditions met";

      await serviceClient
        .from("alert_configs")
        .update({
          last_evaluated_at: new Date().toISOString(),
          last_status_note: statusNote,
        })
        .eq("id", alert.id);

      details.push({
        alertId: alert.id,
        symbol: alert.symbol,
        timeframe: alert.timeframe,
        newSignals: ruleNewCount,
        emailSent: ruleEmailSent,
        telegramSent: ruleTelegramSent,
        status: statusNote,
      });
    } catch (err) {
      const msg =
        err instanceof MarketDataError || err instanceof Error
          ? err.message
          : "Market data failure";
      await serviceClient
        .from("alert_configs")
        .update({
          last_evaluated_at: new Date().toISOString(),
          last_status_note: `Halted: ${msg}`,
        })
        .eq("id", alert.id);
      details.push({
        alertId: alert.id,
        symbol: alert.symbol,
        timeframe: alert.timeframe,
        newSignals: 0,
        emailSent: false,
        telegramSent: false,
        status: `Halted: ${msg}`,
      });
    }
  }

  return NextResponse.json({
    evaluated: activeAlerts.length,
    newSignals,
    emailsSent,
    telegramSent,
    details,
    evaluatedAt: new Date().toISOString(),
  });
}
