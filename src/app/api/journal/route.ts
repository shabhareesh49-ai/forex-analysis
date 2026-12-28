import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { journalCreateSchema } from "@/lib/validation/schemas";

function mapRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    symbol: row.symbol,
    direction: row.direction,
    timeframe: row.timeframe,
    strategyId: row.strategy_id,
    entryTime: row.entry_time,
    exitTime: row.exit_time,
    entryPrice: Number(row.entry_price),
    exitPrice: row.exit_price === null ? null : Number(row.exit_price),
    stopLoss: Number(row.stop_loss),
    takeProfit: Number(row.take_profit),
    positionSize: Number(row.position_size),
    riskAmount: Number(row.risk_amount),
    riskPct: Number(row.risk_pct),
    outcome: row.outcome,
    pnl: row.pnl === null ? null : Number(row.pnl),
    rMultiple: row.r_multiple === null ? null : Number(row.r_multiple),
    notes: row.notes,
    tags: row.tags ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("trade_journal")
    .select("*")
    .eq("user_id", user.id)
    .order("entry_time", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ entries: (data ?? []).map((r) => mapRow(r)) });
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

  const parsed = journalCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const { data, error } = await supabase
    .from("trade_journal")
    .insert({
      user_id: user.id,
      symbol: d.symbol,
      direction: d.direction,
      timeframe: d.timeframe,
      strategy_id: d.strategyId ?? null,
      entry_time: new Date(d.entryTime).toISOString(),
      exit_time: d.exitTime ? new Date(d.exitTime).toISOString() : null,
      entry_price: d.entryPrice,
      exit_price: d.exitPrice ?? null,
      stop_loss: d.stopLoss,
      take_profit: d.takeProfit,
      position_size: d.positionSize,
      risk_amount: d.riskAmount,
      risk_pct: d.riskPct,
      outcome: d.outcome,
      pnl: d.pnl ?? null,
      r_multiple: d.rMultiple ?? null,
      notes: d.notes,
      tags: d.tags,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ entry: mapRow(data) }, { status: 201 });
}
