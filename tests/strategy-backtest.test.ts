import { describe, expect, it } from "vitest";
import { runHistoricalBacktest } from "@/lib/backtest/engine";
import { createExampleStrategyDefinition } from "@/lib/strategy/engine";
import { calculatePositionSize } from "@/lib/strategy/position-sizing";
import type { Candle } from "@/types/market";

function makeSyntheticTrendFixture(count: number): Candle[] {
  const startUnix = Date.parse("2026-01-05T08:00:00Z") / 1000;
  const candles: Candle[] = [];
  let price = 1.08;
  for (let i = 0; i < count; i += 1) {
    // Oscillating upward then downward trend to exercise entries & exits
    const drift = i < count / 2 ? 0.00035 : -0.00035;
    const noise = Math.sin(i / 4) * 0.0008;
    const open = price;
    const close = open + drift + noise * 0.15;
    const high = Math.max(open, close) + 0.0012;
    const low = Math.min(open, close) - 0.0012;
    price = close;
    const time = startUnix + i * 3600;
    candles.push({
      time,
      openTimeIso: new Date(time * 1000).toISOString(),
      open,
      high,
      low,
      close,
      volume: null,
      isClosed: true,
    });
  }
  return candles;
}

describe("Position sizing", () => {
  it("sizes EUR/USD accurately based on 1% risk and pip distance", () => {
    const res = calculatePositionSize({
      accountBalance: 10000,
      riskPerTradePct: 1,
      entryPrice: 1.1,
      stopLossPrice: 1.098, // 20 pips
      symbol: "EUR/USD",
    });

    expect(res.riskAmount).toBeCloseTo(100, 4);
    expect(res.stopDistancePips).toBeCloseTo(20, 4);
    // $100 risk / 0.0020 move = 50,000 units = 0.50 standard lots
    expect(res.units).toBeCloseTo(50000, 1);
    expect(res.standardLots).toBeCloseTo(0.5, 4);
  });

  it("handles zero stop distance safely", () => {
    const res = calculatePositionSize({
      accountBalance: 10000,
      riskPerTradePct: 1,
      entryPrice: 2600,
      stopLossPrice: 2600,
      symbol: "XAU/USD",
    });
    expect(res.units).toBe(0);
    expect(res.standardLots).toBe(0);
  });

  it("sizes XAU/USD with 100 oz standard contract size", () => {
    const res = calculatePositionSize({
      accountBalance: 10000,
      riskPerTradePct: 2,
      entryPrice: 2650,
      stopLossPrice: 2640, // $10 move = 100 gold pips (0.1)
      symbol: "XAU/USD",
    });
    expect(res.riskAmount).toBeCloseTo(200, 4);
    expect(res.units).toBeCloseTo(20, 4); // 20 oz
    expect(res.standardLots).toBeCloseTo(0.2, 4);
  });
});

describe("Historical backtesting engine", () => {
  it("rejects insufficient candle history", () => {
    expect(() =>
      runHistoricalBacktest({
        candles: makeSyntheticTrendFixture(20),
        provider: "twelve_data",
        definition: createExampleStrategyDefinition(),
        config: {
          strategyName: "Test",
          strategyVersionNumber: 1,
          symbol: "EUR/USD",
          timeframe: "1h",
          initialCapital: 10000,
          riskPerTradePct: 1,
          spreadPips: 1,
          commissionPerLot: 0,
          slippagePips: 0.1,
          executionAssumption: "conservative_sl_first",
        },
      })
    ).toThrow(/Insufficient/);
  });

  it("executes deterministically with equity curve, drawdown, and sample warnings", () => {
    const result = runHistoricalBacktest({
      candles: makeSyntheticTrendFixture(220),
      provider: "twelve_data",
      definition: createExampleStrategyDefinition(),
      config: {
        strategyName: "Research Fixture Test",
        strategyVersionNumber: 1,
        symbol: "EUR/USD",
        timeframe: "1h",
        initialCapital: 10000,
        riskPerTradePct: 1,
        spreadPips: 1.2,
        commissionPerLot: 0,
        slippagePips: 0.2,
        executionAssumption: "conservative_sl_first",
        outOfSampleSplitPct: 25,
        walkForwardFolds: 3,
      },
    });

    expect(result.candleCount).toBe(220);
    expect(result.equityCurve.length).toBe(220);
    expect(result.metrics.maxDrawdownPct).toBeGreaterThanOrEqual(0);
    expect(result.walkForwardSummary?.length).toBe(3);
    if (result.metrics.totalTrades < 30) {
      expect(result.sampleWarning).toContain("Small sample warning");
    }
  });

  it("applies conservative SL-first exit when both SL and TP fall inside one candle", () => {
    const candles = makeSyntheticTrendFixture(120);
    // Inject an extreme spike bar right after warmup to force both SL & TP touch if in position
    const def = createExampleStrategyDefinition();
    def.allowedSessions = ["asian", "london", "new_york"];
    def.entryRules = {
      long: [
        {
          id: "always_long",
          left: "close",
          operator: "gt",
          right: { kind: "value", value: 0 },
        },
      ],
      short: [],
    };
    def.exitRules = { long: [], short: [] };
    def.riskConfig = {
      stopLossMode: "pips",
      stopLossValue: 10,
      takeProfitMode: "pips",
      takeProfitValue: 10,
      riskPerTradePct: 1,
    };

    // Bar 1 entry executes at bar 1 open; force huge range on bar 1 covering both SL & TP
    candles[1] = {
      ...candles[1],
      high: candles[1].open + 0.05,
      low: candles[1].open - 0.05,
    };

    const result = runHistoricalBacktest({
      candles,
      provider: "oanda",
      definition: def,
      config: {
        strategyName: "Ambiguous Bar Test",
        strategyVersionNumber: 1,
        symbol: "EUR/USD",
        timeframe: "1h",
        initialCapital: 10000,
        riskPerTradePct: 1,
        spreadPips: 0,
        commissionPerLot: 0,
        slippagePips: 0,
        executionAssumption: "conservative_sl_first",
      },
    });

    expect(result.trades.length).toBeGreaterThan(0);
    expect(result.trades[0].exitReason).toBe("ambiguous_sl_first");
    expect(result.trades[0].pnl).toBeLessThan(0);
  });
});
