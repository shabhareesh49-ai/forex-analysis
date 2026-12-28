import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { journalUpdateSchema } from "@/lib/validation/schemas";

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

  const parsed = journalUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const updates: Record<string, unknown> = {};
  if (d.symbol !== undefined) updates.symbol = d.symbol;
  if (d.direction !== undefined) updates.direction = d.direction;
  if (d.timeframe !== undefined) updates.timeframe = d.timeframe;
  if (d.strategyId !== undefined) updates.strategy_id = d.strategyId;
  if (d.entryTime !== undefined) updates.entry_time = new Date(d.entryTime).toISOString();
  if (d.exitTime !== undefined)
    updates.exit_time = d.exitTime ? new Date(d.exitTime).toISOString() : null;
  if (d.entryPrice !== undefined) updates.entry_price = d.entryPrice;
  if (d.exitPrice !== undefined) updates.exit_price = d.exitPrice;
  if (d.stopLoss !== undefined) updates.stop_loss = d.stopLoss;
  if (d.takeProfit !== undefined) updates.take_profit = d.takeProfit;
  if (d.positionSize !== undefined) updates.position_size = d.positionSize;
  if (d.riskAmount !== undefined) updates.risk_amount = d.riskAmount;
  if (d.riskPct !== undefined) updates.risk_pct = d.riskPct;
  if (d.outcome !== undefined) updates.outcome = d.outcome;
  if (d.pnl !== undefined) updates.pnl = d.pnl;
  if (d.rMultiple !== undefined) updates.r_multiple = d.rMultiple;
  if (d.notes !== undefined) updates.notes = d.notes;
  if (d.tags !== undefined) updates.tags = d.tags;

  const { data, error } = await supabase
    .from("trade_journal")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Journal entry not found" }, { status: 404 });

  return NextResponse.json({ id: data.id, updated: true });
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
    .from("trade_journal")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: id });
}
