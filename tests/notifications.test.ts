import { describe, expect, it } from "vitest";
import { evaluateStrategyForAlert } from "@/lib/alerts/engine";
import { formatAlertMessage, normalizeNotificationSettings } from "@/lib/notifications";
import { createExampleStrategyDefinition } from "@/lib/strategy/engine";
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
      high: close + 0.0006,
      low: close - 0.0006,
      close,
      volume: null,
      isClosed: true,
    };
  });
}

describe("Alert notification formatting & closed-candle exit rules", () => {
  it("normalizes notification settings safely with defaults", () => {
    expect(normalizeNotificationSettings(null)).toEqual({
      emailEnabled: false,
      telegramEnabled: false,
      telegramChatId: "",
      includeAiSummary: false,
    });
    expect(
      normalizeNotificationSettings({
        emailEnabled: true,
        telegramEnabled: true,
        telegramChatId: "  12345  ",
        includeAiSummary: 1,
      })
    ).toEqual({
      emailEnabled: true,
      telegramEnabled: true,
      telegramChatId: "12345",
      includeAiSummary: true,
    });
  });

  it("formats BUY/LONG entry alert with disclaimer and optional AI summary", () => {
    const msg = formatAlertMessage({
      alertName: "EUR/USD 1H",
      symbol: "EUR/USD",
      timeframe: "1h",
      strategyVersionNumber: 2,
      signal: {
        signalType: "entry_met",
        direction: "long",
        candleTimestamp: "2026-12-30T04:00:00.000Z",
        entryReference: 1.085,
        stopLoss: 1.082,
        takeProfit: 1.091,
        riskReward: 2.0,
        indicatorValues: { rsi14: 58.4, ema20: 1.0842 },
        reason: "Entry condition met (closed candle): EMA 20 > EMA 50",
        provider: "twelve_data",
      },
      aiSummary: "Momentum aligned upward; watch nearby resistance.",
    });

    expect(msg.subject).toContain("BUY / LONG ENTRY CONDITION MET");
    expect(msg.text).toContain("1.08500");
    expect(msg.text).toContain("Not financial advice");
    expect(msg.text).toContain("AI Chart Summary");
    expect(msg.html).toContain("EUR/USD");
  });

  it("formats EXIT / CLOSE alert cleanly", () => {
    const msg = formatAlertMessage({
      alertName: "XAU/USD 1H",
      symbol: "XAU/USD",
      timeframe: "1h",
      strategyVersionNumber: 1,
      signal: {
        signalType: "invalidation",
        direction: "long",
        candleTimestamp: "2026-12-30T04:00:00.000Z",
        entryReference: 2650.5,
        stopLoss: 2640,
        takeProfit: 2670,
        riskReward: 0,
        indicatorValues: { ema20: 2649.1 },
        reason: "Exit/close condition met (closed candle): EMA 20 crossed below EMA 50",
        provider: "twelve_data",
      },
    });
    expect(msg.subject).toContain("EXIT / CLOSE LONG CONDITION MET");
  });

  it("emits exit/close invalidation signal when exit rule matches on closed candle", () => {
    const def = createExampleStrategyDefinition();
    def.allowedSessions = ["asian", "london", "new_york"];
    def.entryRules = { long: [], short: [] };
    def.exitRules = {
      long: [
        {
          id: "exit_always",
          left: "close",
          operator: "gt",
          right: { kind: "value", value: 0 },
          description: "Exit condition triggered",
        },
      ],
      short: [],
    };
    const candles = makeRecentClosedCandles(100, "2026-12-30T04:00:00Z");
    const res = evaluateStrategyForAlert({
      symbol: "EUR/USD",
      timeframe: "1h",
      provider: "twelve_data",
      candles,
      definition: def,
      requireClosedCandle: true,
      verifiedBacktestId: "11111111-1111-4111-8111-111111111111",
      nowMs: Date.parse("2026-12-30T05:00:00Z"),
    });
    expect(res.emitted).toHaveLength(1);
    expect(res.emitted[0].signalType).toBe("invalidation");
    expect(res.emitted[0].direction).toBe("long");
  });
});
