import { NextResponse } from "next/server";
import { getAdminAllowlist, isAdminUser } from "@/lib/supabase/admin";
import { createSupabaseServiceClient, getAuthenticatedUser } from "@/lib/supabase/server";

type CountRow = { user_id: string };

function buildCountMap(rows: CountRow[] | null | undefined): Map<string, number> {
  const map = new Map<string, number>();
  if (!rows) return map;
  for (const row of rows) {
    if (!row.user_id) continue;
    map.set(row.user_id, (map.get(row.user_id) ?? 0) + 1);
  }
  return map;
}

/**
 * Admin-only endpoint listing registered accounts, sign-in timestamps,
 * and aggregate record counts (never exposes other users' private rules or notes).
 */
export async function GET() {
  const { user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (getAdminAllowlist().length === 0) {
    return NextResponse.json(
      {
        error:
          "Admin panel is disabled. Set ADMIN_EMAIL in your server environment variables.",
      },
      { status: 403 }
    );
  }
  if (!isAdminUser(user)) {
    return NextResponse.json({ error: "Forbidden: admin access required" }, { status: 403 });
  }

  const serviceClient = createSupabaseServiceClient();
  if (!serviceClient) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for admin user listing." },
      { status: 503 }
    );
  }

  const allUsers: Array<{
    id: string;
    email: string;
    createdAt: string;
    lastSignInAt: string | null;
    emailConfirmedAt: string | null;
    provider: string;
  }> = [];

  let page = 1;
  const perPage = 200;
  const maxPages = 5;

  while (page <= maxPages) {
    const { data, error } = await serviceClient.auth.admin.listUsers({ page, perPage });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const batch = data?.users ?? [];
    for (const u of batch) {
      allUsers.push({
        id: u.id,
        email: u.email ?? "(no email)",
        createdAt: u.created_at,
        lastSignInAt: u.last_sign_in_at ?? null,
        emailConfirmedAt: u.email_confirmed_at ?? null,
        provider: String(u.app_metadata?.provider ?? "email"),
      });
    }
    if (batch.length < perPage) break;
    page += 1;
  }

  // Fetch only user_id columns to calculate aggregate counts without reading private content
  const [strategiesRes, backtestsRes, journalRes, alertsRes, analysesRes] = await Promise.all([
    serviceClient.from("strategies").select("user_id"),
    serviceClient.from("backtest_runs").select("user_id"),
    serviceClient.from("trade_journal").select("user_id"),
    serviceClient.from("alert_configs").select("user_id"),
    serviceClient.from("analysis_records").select("user_id"),
  ]);

  const strategyCounts = buildCountMap(strategiesRes.data as CountRow[] | null);
  const backtestCounts = buildCountMap(backtestsRes.data as CountRow[] | null);
  const journalCounts = buildCountMap(journalRes.data as CountRow[] | null);
  const alertCounts = buildCountMap(alertsRes.data as CountRow[] | null);
  const analysisCounts = buildCountMap(analysesRes.data as CountRow[] | null);

  const users = allUsers
    .map((u) => ({
      ...u,
      isConfirmed: Boolean(u.emailConfirmedAt),
      counts: {
        strategies: strategyCounts.get(u.id) ?? 0,
        backtests: backtestCounts.get(u.id) ?? 0,
        journalEntries: journalCounts.get(u.id) ?? 0,
        alerts: alertCounts.get(u.id) ?? 0,
        analyses: analysisCounts.get(u.id) ?? 0,
      },
    }))
    .sort((a, b) => {
      const aTime = a.lastSignInAt ? Date.parse(a.lastSignInAt) : 0;
      const bTime = b.lastSignInAt ? Date.parse(b.lastSignInAt) : 0;
      return bTime - aTime;
    });

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const confirmedUsers = users.filter((u) => u.isConfirmed).length;
  const activeLast7Days = users.filter(
    (u) => u.lastSignInAt && Date.parse(u.lastSignInAt) >= sevenDaysAgoMs
  ).length;
  const totalBacktests = users.reduce((acc, u) => acc + u.counts.backtests, 0);

  return NextResponse.json({
    summary: {
      totalUsers: users.length,
      confirmedUsers,
      activeLast7Days,
      totalBacktests,
    },
    users,
    generatedAt: new Date().toISOString(),
  });
}
