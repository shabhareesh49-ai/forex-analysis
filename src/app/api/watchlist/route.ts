import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { instrumentSchema, watchlistAddSchema } from "@/lib/validation/schemas";

export async function GET() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("watchlists")
    .select("id, symbol, display_order, notes, created_at")
    .eq("user_id", user.id)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    items: (data ?? []).map((row) => ({
      id: row.id,
      symbol: row.symbol,
      displayOrder: row.display_order,
      notes: row.notes,
      createdAt: row.created_at,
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

  const parsed = watchlistAddSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("watchlists")
    .upsert(
      {
        user_id: user.id,
        symbol: parsed.data.symbol,
        notes: parsed.data.notes ?? "",
      },
      { onConflict: "user_id,symbol" }
    )
    .select("id, symbol, display_order, notes, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      item: {
        id: data.id,
        symbol: data.symbol,
        displayOrder: data.display_order,
        notes: data.notes,
        createdAt: data.created_at,
      },
    },
    { status: 201 }
  );
}

export async function DELETE(request: Request) {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const parsedSymbol = instrumentSchema.safeParse(searchParams.get("symbol"));
  if (!parsedSymbol.success) {
    return NextResponse.json({ error: "Valid symbol query parameter required" }, { status: 400 });
  }

  const { error } = await supabase
    .from("watchlists")
    .delete()
    .eq("user_id", user.id)
    .eq("symbol", parsedSymbol.data);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: parsedSymbol.data });
}
