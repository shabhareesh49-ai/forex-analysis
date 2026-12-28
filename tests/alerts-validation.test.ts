import { describe, expect, it } from "vitest";
import { evaluateStrategyForAlert } from "@/lib/alerts/engine";
import { createExampleStrategyDefinition } from "@/lib/strategy/engine";
import {
  alertCreateSchema,
  backtestRequestSchema,
  journalCreateSchema,
} from "@/lib/validation/schemas";
import type { Candle } from "@/types/market";

function makeRecentClosedCandles(count: number, latestIso: string): Candle[] {
  const endUnix = Date.parse(latestIso) / 1000;
  return Array.from({ length: count }, (_, idx) => {
    const time = endUnix - (count - 1 - idx) * 3600;
    const close = 1.08 + idx * 0.0002;
    return {
      time,
      openTimeIso: new Date(time * 1000).toISOString(),
      open: close - 0.0001,
      high: close + 0.0005,
      low: close - 0.0005,
      close,
      volume: null,
      isClosed: true,
    };
  });
}

describe("Alert gating & Zod validation", () => {
  it("refuses to emit alerts when no verified backtest ID is linked", () => {
    const candles = makeRecentClosedCandles(100, "2026-03-10T14:00:00Z");
    const res = evaluateStrategyForAlert({
      symbol: "EUR/USD",
      timeframe: "1h",
      provider: "twelve_data",
      candles,
      definition: createExampleStrategyDefinition(),
      requireClosedCandle: true,
      verifiedBacktestId: null,
      nowMs: Date.parse("2026-03-10T15:00:00Z"),
    });
    expect(res.emitted).toHaveLength(0);
    expect(res.skippedReason).toContain("no completed historical backtest");
  });

  it("refuses to emit alerts when market data is stale", () => {
    const candles = makeRecentClosedCandles(100, "2026-03-01T14:00:00Z");
    const res = evaluateStrategyForAlert({
      symbol: "EUR/USD",
      timeframe: "1h",
      provider: "twelve_data",
      candles,
      definition: createExampleStrategyDefinition(),
      requireClosedCandle: true,
      verifiedBacktestId: "11111111-1111-4111-8111-111111111111",
      nowMs: Date.parse("2026-03-10T15:00:00Z"),
    });
    expect(res.emitted).toHaveLength(0);
    expect(res.skippedReason).toContain("stale");
  });

  it("validates API input schemas strictly", () => {
    expect(
      backtestRequestSchema.safeParse({
        symbol: "EUR/USD",
        timeframe: "1h",
        limit: 500,
      }).success
    ).toBe(true);

    expect(
      backtestRequestSchema.safeParse({
        symbol: "FAKE/PAIR",
        timeframe: "1h",
      }).success
    ).toBe(false);

    expect(
      journalCreateSchema.safeParse({
        symbol: "XAU/USD",
        direction: "long",
        entryTime: "2026-03-10T10:00:00Z",
        entryPrice: 2650,
        stopLoss: 2640,
        takeProfit: 2670,
        positionSize: 0.1,
      }).success
    ).toBe(true);

    expect(
      alertCreateSchema.safeParse({
        name: "Test Alert",
        symbol: "GBP/USD",
        timeframe: "4h",
        isActive: false,
      }).success
    ).toBe(true);
  });
});
