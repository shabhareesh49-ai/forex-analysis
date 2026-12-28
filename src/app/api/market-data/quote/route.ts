import { NextResponse } from "next/server";
import { fetchQuoteWithCache, MarketDataError } from "@/lib/market-data";
import { instrumentSchema, providerSchema } from "@/lib/validation/schemas";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbolRes = instrumentSchema.safeParse(searchParams.get("symbol") ?? "EUR/USD");
  if (!symbolRes.success) {
    return NextResponse.json({ error: "Unsupported instrument symbol" }, { status: 400 });
  }

  const providerParam = searchParams.get("provider");
  const providerRes = providerParam ? providerSchema.safeParse(providerParam) : null;
  if (providerRes && !providerRes.success) {
    return NextResponse.json({ error: "Unsupported market data provider" }, { status: 400 });
  }

  try {
    const quote = await fetchQuoteWithCache(
      symbolRes.data,
      providerRes?.success ? providerRes.data : undefined
    );
    return NextResponse.json({ quote });
  } catch (error) {
    if (error instanceof MarketDataError) {
      return NextResponse.json(
        { error: error.message, code: error.code, provider: error.provider },
        { status: error.httpStatus }
      );
    }
    return NextResponse.json(
      { error: "Unexpected error retrieving market quote" },
      { status: 500 }
    );
  }
}
