import { NextResponse } from "next/server";
import { getProviderMetadataList } from "@/lib/market-data";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { alertCreateSchema } from "@/lib/validation/schemas";

export async function GET() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const [{ data: alerts, error: aErr }, { data: signals, error: sErr }] =
    await Promise.all([
      supabase
        .from("alert_configs")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("signal_events")
        .select("*")
        .eq("user_id", user.id)
        .order("candle_timestamp", { ascending: false })
        .limit(50),
    ]);

  if (aErr) return NextResponse.json({ error: aErr.message }, { status: 500 });
  if (sErr) return NextResponse.json({ error: sErr.message }, { status: 500 });

  return NextResponse.json({
    alerts: (alerts ?? []).map((a) => ({
      id: a.id,
      strategyId: a.strategy_id,
      strategyVersionId: a.strategy_version_id,
      name: a.name,
      symbol: a.symbol,
      timeframe: a.timeframe,
      verifiedBacktestId: a.verified_backtest_id,
      requireClosedCandle: a.require_closed_candle,
      isActive: a.is_active,
      lastEvaluatedAt: a.last_evaluated_at,
      lastStatusNote: a.last_status_note,
      createdAt: a.created_at,
      updatedAt: a.updated_at,
    })),
    signals: (signals ?? []).map((s) => ({
      id: s.id,
      alertConfigId: s.alert_config_id,
      strategyVersionId: s.strategy_version_id,
      symbol: s.symbol,
      timeframe: s.timeframe,
      provider: s.provider,
      signalType: s.signal_type,
      direction: s.direction,
      candleTimestamp: s.candle_timestamp,
      entryReference: Number(s.entry_reference),
      stopLoss: Number(s.stop_loss),
      takeProfit: Number(s.take_profit),
      riskReward: Number(s.risk_reward),
      strategyVersionNumber: s.strategy_version_number,
      indicatorValues: s.indicator_values,
      reason: s.reason,
      status: s.status,
      createdAt: s.created_at,
    })),
  });
}

export async function POST(request: Request) {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = alertCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const d = parsed.data;

  // Gate enforcement: live alerts cannot be active without verified provider + completed real backtest
  if (d.isActive) {
    const anyProviderConfigured = getProviderMetadataList().some((p) => p.configured);
    if (!anyProviderConfigured) {
      return NextResponse.json(
        {
          error:
            "Cannot activate live alerts: no market data provider is configured on the server.",
        },
        { status: 400 }
      );
    }
    if (!d.verifiedBacktestId) {
      return NextResponse.json(
        {
          error:
            "Cannot activate live alerts: link a completed historical backtest run first.",
        },
        { status: 400 }
      );
    }
    const { data: bt } = await supabase
      .from("backtest_runs")
      .select("id, status, candle_count")
      .eq("id", d.verifiedBacktestId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!bt || bt.status !== "completed" || bt.candle_count < 60) {
      return NextResponse.json(
        {
          error:
            "Cannot activate live alerts: linked backtest must be completed with at least 60 genuine historical candles.",
        },
        { status: 400 }
      );
    }
  }

  const { data, error } = await supabase
    .from("alert_configs")
    .insert({
      user_id: user.id,
      name: d.name,
      strategy_id: d.strategyId ?? null,
      strategy_version_id: d.strategyVersionId ?? null,
      symbol: d.symbol,
      timeframe: d.timeframe,
      verified_backtest_id: d.verifiedBacktestId ?? null,
      require_closed_candle: d.requireClosedCandle,
      is_active: d.isActive,
      last_status_note: d.isActive
        ? "Active — evaluates closed candles only"
        : "Inactive — requires verified market data and completed historical backtest",
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(
    {
      alert: {
        id: data.id,
        strategyId: data.strategy_id,
        strategyVersionId: data.strategy_version_id,
        name: data.name,
        symbol: data.symbol,
        timeframe: data.timeframe,
        verifiedBacktestId: data.verified_backtest_id,
        requireClosedCandle: data.require_closed_candle,
        isActive: data.is_active,
        lastEvaluatedAt: data.last_evaluated_at,
        lastStatusNote: data.last_status_note,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      },
    },
    { status: 201 }
  );
}
