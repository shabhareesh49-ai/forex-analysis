import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { updateStrategySchema } from "@/lib/validation/schemas";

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

  const { data: s, error } = await supabase
    .from("strategies")
    .select(
      "id, name, description, current_version, is_archived, created_at, updated_at, strategy_versions(id, version_number, timeframe, direction_mode, allowed_sessions, indicators, entry_rules, exit_rules, risk_config, change_note, created_at)"
    )
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!s) return NextResponse.json({ error: "Strategy not found" }, { status: 404 });

  return NextResponse.json({
    strategy: {
      id: s.id,
      name: s.name,
      description: s.description,
      currentVersion: s.current_version,
      isArchived: s.is_archived,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
      versions: (Array.isArray(s.strategy_versions) ? s.strategy_versions : [])
        .sort((a, b) => b.version_number - a.version_number)
        .map((v) => ({
          id: v.id,
          strategyId: s.id,
          versionNumber: v.version_number,
          changeNote: v.change_note,
          createdAt: v.created_at,
          definition: {
            timeframe: v.timeframe,
            directionMode: v.direction_mode,
            allowedSessions: v.allowed_sessions,
            indicators: v.indicators,
            entryRules: v.entry_rules,
            exitRules: v.exit_rules,
            riskConfig: v.risk_config,
          },
        })),
    },
  });
}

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

  const parsed = updateStrategySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { data: existing, error: fetchErr } = await supabase
    .from("strategies")
    .select("id, current_version")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "Strategy not found" }, { status: 404 });

  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.description !== undefined) updates.description = parsed.data.description;
  if (parsed.data.isArchived !== undefined) updates.is_archived = parsed.data.isArchived;

  let newVersionNumber = existing.current_version;
  if (parsed.data.definition) {
    newVersionNumber = existing.current_version + 1;
    updates.current_version = newVersionNumber;

    const def = parsed.data.definition;
    const { error: verErr } = await supabase.from("strategy_versions").insert({
      strategy_id: id,
      user_id: user.id,
      version_number: newVersionNumber,
      timeframe: def.timeframe,
      direction_mode: def.directionMode,
      allowed_sessions: def.allowedSessions,
      indicators: def.indicators,
      entry_rules: def.entryRules,
      exit_rules: def.exitRules,
      risk_config: def.riskConfig,
      change_note: parsed.data.changeNote || `Version ${newVersionNumber}`,
    });

    if (verErr) {
      return NextResponse.json({ error: verErr.message }, { status: 500 });
    }
  }

  if (Object.keys(updates).length > 0) {
    const { error: updErr } = await supabase
      .from("strategies")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }
  }

  return NextResponse.json({ id, currentVersion: newVersionNumber });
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
    .from("strategies")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: id });
}
