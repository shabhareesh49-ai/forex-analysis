import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { profileUpdateSchema } from "@/lib/validation/schemas";

export async function GET() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    profile: data
      ? {
          id: data.id,
          displayName: data.display_name,
          defaultInstrument: data.default_instrument,
          defaultTimeframe: data.default_timeframe,
          timezone: data.timezone,
          preferredProvider: data.preferred_provider,
          chartSettings: data.chart_settings,
          riskSettings: data.risk_settings,
          notificationSettings: data.notification_settings,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        }
      : null,
    email: user.email ?? null,
  });
}

export async function PATCH(request: Request) {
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

  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.displayName !== undefined) updates.display_name = parsed.data.displayName;
  if (parsed.data.defaultInstrument !== undefined)
    updates.default_instrument = parsed.data.defaultInstrument;
  if (parsed.data.defaultTimeframe !== undefined)
    updates.default_timeframe = parsed.data.defaultTimeframe;
  if (parsed.data.timezone !== undefined) updates.timezone = parsed.data.timezone;
  if (parsed.data.preferredProvider !== undefined)
    updates.preferred_provider = parsed.data.preferredProvider;
  if (parsed.data.chartSettings !== undefined) updates.chart_settings = parsed.data.chartSettings;
  if (parsed.data.riskSettings !== undefined) updates.risk_settings = parsed.data.riskSettings;
  if (parsed.data.notificationSettings !== undefined)
    updates.notification_settings = parsed.data.notificationSettings;

  // Upsert so accounts created before the schema trigger ran still get a profile row seamlessly
  const { data, error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        ...updates,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    profile: {
      id: data.id,
      displayName: data.display_name,
      defaultInstrument: data.default_instrument,
      defaultTimeframe: data.default_timeframe,
      timezone: data.timezone,
      preferredProvider: data.preferred_provider,
      chartSettings: data.chart_settings,
      riskSettings: data.risk_settings,
      notificationSettings: data.notification_settings,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    },
  });
}
