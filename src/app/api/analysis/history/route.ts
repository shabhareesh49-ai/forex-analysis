import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export async function GET() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("analysis_records")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    records: (data ?? []).map((row) => ({
      id: row.id,
      symbol: row.symbol,
      timeframe: row.timeframe,
      provider: row.provider,
      analysisType: row.analysis_type,
      candleCount: row.candle_count,
      lastCandleTime: row.last_candle_time,
      summary: row.summary,
      aiReport: row.ai_report,
      aiModel: row.ai_model,
      createdAt: row.created_at,
    })),
  });
}
