import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { createStrategySchema } from "@/lib/validation/schemas";

export async function GET() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data: strategies, error } = await supabase
    .from("strategies")
    .select(
      "id, name, description, current_version, is_archived, created_at, updated_at, strategy_versions(id, version_number, timeframe, direction_mode, allowed_sessions, indicators, entry_rules, exit_rules, risk_config, change_note, created_at)"
    )
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    strategies: (strategies ?? []).map((s) => ({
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

  const parsed = createStrategySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { name, description, definition, changeNote } = parsed.data;

  const { data: strategy, error: sErr } = await supabase
    .from("strategies")
    .insert({
      user_id: user.id,
      name,
      description,
      current_version: 1,
    })
    .select("*")
    .single();

  if (sErr || !strategy) {
    return NextResponse.json({ error: sErr?.message ?? "Failed to create strategy" }, { status: 500 });
  }

  const { data: version, error: vErr } = await supabase
    .from("strategy_versions")
    .insert({
      strategy_id: strategy.id,
      user_id: user.id,
      version_number: 1,
      timeframe: definition.timeframe,
      direction_mode: definition.directionMode,
      allowed_sessions: definition.allowedSessions,
      indicators: definition.indicators,
      entry_rules: definition.entryRules,
      exit_rules: definition.exitRules,
      risk_config: definition.riskConfig,
      change_note: changeNote,
    })
    .select("*")
    .single();

  if (vErr || !version) {
    await supabase.from("strategies").delete().eq("id", strategy.id).eq("user_id", user.id);
    return NextResponse.json(
      { error: vErr?.message ?? "Failed to create strategy version" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      strategy: {
        id: strategy.id,
        name: strategy.name,
        description: strategy.description,
        currentVersion: strategy.current_version,
        isArchived: strategy.is_archived,
        createdAt: strategy.created_at,
        updatedAt: strategy.updated_at,
        versions: [
          {
            id: version.id,
            strategyId: strategy.id,
            versionNumber: version.version_number,
            changeNote: version.change_note,
            createdAt: version.created_at,
            definition,
          },
        ],
      },
    },
    { status: 201 }
  );
}
