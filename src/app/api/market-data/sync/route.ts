import { NextResponse } from "next/server";
import { fetchCandlesWithCache, MarketDataError } from "@/lib/market-data";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { SUPPORTED_INSTRUMENTS, type InstrumentSymbol, type Timeframe } from "@/types/market";

/**
 * Scheduled or manual candle sync endpoint.
 * Protected by CRON_SECRET Bearer token OR an authenticated user session.
 */
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  const authorizedByCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!authorizedByCron) {
    const { user } = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized: valid session or CRON_SECRET required" },
        { status: 401 }
      );
    }
  }

  let symbols: InstrumentSymbol[] = [...SUPPORTED_INSTRUMENTS];
  let timeframe: Timeframe = "1h";
  try {
    const body = (await request.json()) as {
      symbols?: InstrumentSymbol[];
      timeframe?: Timeframe;
    };
    if (Array.isArray(body.symbols) && body.symbols.length > 0) {
      symbols = body.symbols.filter((s): s is InstrumentSymbol =>
        (SUPPORTED_INSTRUMENTS as readonly string[]).includes(s)
      );
    }
    if (body.timeframe) {
      timeframe = body.timeframe;
    }
  } catch {
    // Allow empty body to sync defaults
  }

  const results: Array<{
    symbol: InstrumentSymbol;
    status: "ok" | "error";
    candles?: number;
    error?: string;
  }> = [];

  for (const symbol of symbols) {
    try {
      const series = await fetchCandlesWithCache({
        symbol,
        timeframe,
        limit: 250,
        forceRefresh: true,
      });
      results.push({ symbol, status: "ok", candles: series.candles.length });
    } catch (error) {
      results.push({
        symbol,
        status: "error",
        error:
          error instanceof MarketDataError || error instanceof Error
            ? error.message
            : "Unknown sync failure",
      });
    }
  }

  return NextResponse.json({
    timeframe,
    syncedAt: new Date().toISOString(),
    results,
  });
}
