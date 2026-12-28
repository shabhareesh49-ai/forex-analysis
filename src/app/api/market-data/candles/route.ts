import { NextResponse } from "next/server";
import { fetchCandlesWithCache, MarketDataError } from "@/lib/market-data";
import {
  instrumentSchema,
  providerSchema,
  timeframeSchema,
} from "@/lib/validation/schemas";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbolRes = instrumentSchema.safeParse(searchParams.get("symbol") ?? "EUR/USD");
  if (!symbolRes.success) {
    return NextResponse.json({ error: "Unsupported instrument symbol" }, { status: 400 });
  }

  const tfRes = timeframeSchema.safeParse(searchParams.get("timeframe") ?? "1h");
  if (!tfRes.success) {
    return NextResponse.json({ error: "Unsupported timeframe" }, { status: 400 });
  }

  const providerParam = searchParams.get("provider");
  const providerRes = providerParam ? providerSchema.safeParse(providerParam) : null;
  if (providerRes && !providerRes.success) {
    return NextResponse.json({ error: "Unsupported market data provider" }, { status: 400 });
  }

  const rawLimit = Number(searchParams.get("limit") ?? 300);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 10), 5000) : 300;
  const startDate = searchParams.get("startDate") || undefined;
  const endDate = searchParams.get("endDate") || undefined;
  const forceRefresh = searchParams.get("refresh") === "true";

  try {
    const result = await fetchCandlesWithCache({
      symbol: symbolRes.data,
      timeframe: tfRes.data,
      limit,
      providerId: providerRes?.success ? providerRes.data : undefined,
      startDate,
      endDate,
      forceRefresh,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof MarketDataError) {
      return NextResponse.json(
        { error: error.message, code: error.code, provider: error.provider },
        { status: error.httpStatus }
      );
    }
    return NextResponse.json(
      { error: "Unexpected error retrieving historical candles" },
      { status: 500 }
    );
  }
}
