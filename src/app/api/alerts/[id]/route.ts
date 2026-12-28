import { NextResponse } from "next/server";
import { getProviderMetadataList } from "@/lib/market-data";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { alertUpdateSchema } from "@/lib/validation/schemas";

export async function PATCH(
  request: Request,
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = alertUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { data: existing, error: fErr } = await supabase
    .from("alert_configs")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fErr) return NextResponse.json({ error: fErr.message }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "Alert config not found" }, { status: 404 });

  const nextActive = parsed.data.isActive ?? existing.is_active;
  const nextStrategyVersionId =
    parsed.data.strategyVersionId !== undefined
      ? parsed.data.strategyVersionId
      : existing.strategy_version_id;
  const nextBacktestId =
    parsed.data.verifiedBacktestId !== undefined
      ? parsed.data.verifiedBacktestId
      : existing.verified_backtest_id;

  let resolvedStrategyId: string | null | undefined;
  if (parsed.data.strategyVersionId !== undefined) {
    if (parsed.data.strategyVersionId === null) {
      resolvedStrategyId = null;
    } else {
      const { data: ver } = await supabase
        .from("strategy_versions")
        .select("id, strategy_id")
        .eq("id", parsed.data.strategyVersionId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!ver) {
        return NextResponse.json({ error: "Selected strategy version not found." }, { status: 404 });
      }
      resolvedStrategyId = ver.strategy_id;
    }
  }

  if (parsed.data.verifiedBacktestId !== undefined && parsed.data.verifiedBacktestId !== null) {
    const { data: bt } = await supabase
      .from("backtest_runs")
      .select("id, status, candle_count")
      .eq("id", parsed.data.verifiedBacktestId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!bt || bt.status !== "completed" || bt.candle_count < 60) {
      return NextResponse.json(
        {
          error:
            "Linked backtest must be a completed run with at least 60 genuine historical candles.",
        },
        { status: 400 }
      );
    }
  }

  if (nextActive) {
    const anyProviderConfigured = getProviderMetadataList().some((p) => p.configured);
    if (!anyProviderConfigured) {
      return NextResponse.json(
        { error: "Cannot activate: no market data provider is configured." },
        { status: 400 }
      );
    }
    if (!nextStrategyVersionId) {
      return NextResponse.json(
        { error: "Cannot activate: link a saved strategy version first." },
        { status: 400 }
      );
    }
    if (!nextBacktestId) {
      return NextResponse.json(
        { error: "Cannot activate: link a completed historical backtest run first." },
        { status: 400 }
      );
    }
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.strategyVersionId !== undefined) {
    updates.strategy_version_id = parsed.data.strategyVersionId;
    updates.strategy_id = resolvedStrategyId ?? null;
  }
  if (parsed.data.verifiedBacktestId !== undefined)
    updates.verified_backtest_id = parsed.data.verifiedBacktestId;
  if (parsed.data.requireClosedCandle !== undefined)
    updates.require_closed_candle = parsed.data.requireClosedCandle;
  if (parsed.data.isActive !== undefined) {
    updates.is_active = parsed.data.isActive;
    updates.last_status_note = parsed.data.isActive
      ? "Active — evaluates closed candles only"
      : "Paused by user";
  } else if (nextStrategyVersionId && nextBacktestId && !nextActive) {
    updates.last_status_note = "Linked and ready — click Activate to enable";
  } else if (!nextActive && (!nextStrategyVersionId || !nextBacktestId)) {
    updates.last_status_note =
      "Inactive — link both a saved strategy version and completed historical backtest";
  }

  const { data, error } = await supabase
    .from("alert_configs")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Alert config not found" }, { status: 404 });
  return NextResponse.json({ alert: data });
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
    .from("alert_configs")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: id });
}
