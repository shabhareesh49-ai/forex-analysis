import { getInstrumentSpec } from "@/lib/constants/instruments";
import type { IndicatorSeriesBundle } from "@/lib/indicators";
import type { Candle, InstrumentSymbol } from "@/types/market";
import type {
  IndicatorId,
  StrategyDefinition,
  StrategyRuleCondition,
  TradingSession,
} from "@/types/strategy";

export const EXAMPLE_RESEARCH_STRATEGY_NAME =
  "EMA 20/50 + RSI 14 + ATR Research Template";

/**
 * Unvalidated example research preset for testing only.
 * Not claimed to be profitable.
 */
export function createExampleStrategyDefinition(): StrategyDefinition {
  return {
    timeframe: "1h",
    directionMode: "both",
    allowedSessions: ["london", "new_york"],
    indicators: [
      { id: "ema20", type: "ema", params: { period: 20 }, enabled: true },
      { id: "ema50", type: "ema", params: { period: 50 }, enabled: true },
      { id: "rsi14", type: "rsi", params: { period: 14 }, enabled: true },
      { id: "atr14", type: "atr", params: { period: 14 }, enabled: true },
    ],
    entryRules: {
      long: [
        {
          id: "l1",
          left: "ema_20",
          operator: "gt",
          right: { kind: "indicator", id: "ema_50" },
          description: "EMA 20 above EMA 50",
        },
        {
          id: "l2",
          left: "rsi_14",
          operator: "gt",
          right: { kind: "value", value: 50 },
          description: "RSI 14 momentum above 50",
        },
        {
          id: "l3",
          left: "close",
          operator: "gt",
          right: { kind: "indicator", id: "ema_20" },
          description: "Close above EMA 20",
        },
        {
          id: "l4",
          left: "atr_14",
          operator: "gt",
          right: { kind: "value", value: 0 },
          description: "ATR 14 available",
        },
      ],
      short: [
        {
          id: "s1",
          left: "ema_20",
          operator: "lt",
          right: { kind: "indicator", id: "ema_50" },
          description: "EMA 20 below EMA 50",
        },
        {
          id: "s2",
          left: "rsi_14",
          operator: "lt",
          right: { kind: "value", value: 50 },
          description: "RSI 14 momentum below 50",
        },
        {
          id: "s3",
          left: "close",
          operator: "lt",
          right: { kind: "indicator", id: "ema_20" },
          description: "Close below EMA 20",
        },
        {
          id: "s4",
          left: "atr_14",
          operator: "gt",
          right: { kind: "value", value: 0 },
          description: "ATR 14 available",
        },
      ],
    },
    exitRules: {
      long: [
        {
          id: "xl1",
          left: "ema_20",
          operator: "crosses_below",
          right: { kind: "indicator", id: "ema_50" },
          description: "EMA 20 crosses below EMA 50",
        },
      ],
      short: [
        {
          id: "xs1",
          left: "ema_20",
          operator: "crosses_above",
          right: { kind: "indicator", id: "ema_50" },
          description: "EMA 20 crosses above EMA 50",
        },
      ],
    },
    riskConfig: {
      stopLossMode: "atr_multiple",
      stopLossValue: 1.5,
      takeProfitMode: "risk_reward",
      takeProfitValue: 2.0,
      riskPerTradePct: 1.0,
    },
  };
}

export function getTradingSessionUtc(openTimeIso: string): TradingSession[] {
  const hour = new Date(openTimeIso).getUTCHours();
  const active: TradingSession[] = [];
  // Standard UTC research session windows
  if (hour >= 0 && hour < 9) active.push("asian");
  if (hour >= 7 && hour < 16) active.push("london");
  if (hour >= 12 && hour < 21) active.push("new_york");
  return active;
}

export function isBarInAllowedSessions(
  openTimeIso: string,
  allowed: TradingSession[]
): boolean {
  if (allowed.length === 0) return true;
  const barSessions = getTradingSessionUtc(openTimeIso);
  // If outside 00-21 (late NY rollover), allow only if asian/new_york includes rollover check
  if (barSessions.length === 0) return allowed.includes("asian");
  return barSessions.some((s) => allowed.includes(s));
}

export function getIndicatorValueAt(
  id: IndicatorId,
  barIndex: number,
  candles: Candle[],
  bundle: IndicatorSeriesBundle
): number | null {
  if (barIndex < 0 || barIndex >= candles.length) return null;
  const c = candles[barIndex];
  switch (id) {
    case "close":
      return c.close;
    case "open":
      return c.open;
    case "high":
      return c.high;
    case "low":
      return c.low;
    case "ema_9":
      return bundle.ema9[barIndex];
    case "ema_20":
      return bundle.ema20[barIndex];
    case "ema_50":
      return bundle.ema50[barIndex];
    case "ema_200":
      return bundle.ema200[barIndex];
    case "sma_20":
      return bundle.sma20[barIndex];
    case "rsi_14":
      return bundle.rsi14[barIndex];
    case "macd_line":
      return bundle.macd.line[barIndex];
    case "macd_signal":
      return bundle.macd.signal[barIndex];
    case "macd_histogram":
      return bundle.macd.histogram[barIndex];
    case "bb_upper":
      return bundle.bollinger.upper[barIndex];
    case "bb_middle":
      return bundle.bollinger.middle[barIndex];
    case "bb_lower":
      return bundle.bollinger.lower[barIndex];
    case "atr_14":
      return bundle.atr14[barIndex];
    case "adx_14":
      return bundle.adx14.adx[barIndex];
    case "plus_di":
      return bundle.adx14.plusDi[barIndex];
    case "minus_di":
      return bundle.adx14.minusDi[barIndex];
    case "stoch_rsi_k":
      return bundle.stochRsi.k[barIndex];
    case "stoch_rsi_d":
      return bundle.stochRsi.d[barIndex];
    case "vwap":
      return bundle.vwap[barIndex];
  }
}

export function evaluateRuleConditionAt(
  rule: StrategyRuleCondition,
  barIndex: number,
  candles: Candle[],
  bundle: IndicatorSeriesBundle
): boolean {
  const leftCurr = getIndicatorValueAt(rule.left, barIndex, candles, bundle);
  const rightCurr =
    rule.right.kind === "value"
      ? rule.right.value
      : getIndicatorValueAt(rule.right.id, barIndex, candles, bundle);

  if (leftCurr === null || rightCurr === null) return false;

  switch (rule.operator) {
    case "gt":
      return leftCurr > rightCurr;
    case "gte":
      return leftCurr >= rightCurr;
    case "lt":
      return leftCurr < rightCurr;
    case "lte":
      return leftCurr <= rightCurr;
    case "crosses_above": {
      if (barIndex < 1) return false;
      const leftPrev = getIndicatorValueAt(rule.left, barIndex - 1, candles, bundle);
      const rightPrev =
        rule.right.kind === "value"
          ? rule.right.value
          : getIndicatorValueAt(rule.right.id, barIndex - 1, candles, bundle);
      if (leftPrev === null || rightPrev === null) return false;
      return leftPrev <= rightPrev && leftCurr > rightCurr;
    }
    case "crosses_below": {
      if (barIndex < 1) return false;
      const leftPrev = getIndicatorValueAt(rule.left, barIndex - 1, candles, bundle);
      const rightPrev =
        rule.right.kind === "value"
          ? rule.right.value
          : getIndicatorValueAt(rule.right.id, barIndex - 1, candles, bundle);
      if (leftPrev === null || rightPrev === null) return false;
      return leftPrev >= rightPrev && leftCurr < rightCurr;
    }
  }
}

export function evaluateRuleSetAt(
  rules: StrategyRuleCondition[],
  barIndex: number,
  candles: Candle[],
  bundle: IndicatorSeriesBundle
): { matched: boolean; reasons: string[] } {
  if (rules.length === 0) return { matched: false, reasons: [] };
  const reasons: string[] = [];
  for (const rule of rules) {
    const ok = evaluateRuleConditionAt(rule, barIndex, candles, bundle);
    if (!ok) return { matched: false, reasons: [] };
    reasons.push(
      rule.description ||
        `${rule.left} ${rule.operator} ${
          rule.right.kind === "value" ? rule.right.value : rule.right.id
        }`
    );
  }
  return { matched: true, reasons };
}

export function computeStopAndTargetPrices(params: {
  symbol: InstrumentSymbol;
  direction: "long" | "short";
  entryPrice: number;
  atr: number | null;
  definition: StrategyDefinition;
}): { stopLoss: number; takeProfit: number } | null {
  const spec = getInstrumentSpec(params.symbol);
  const { stopLossMode, stopLossValue, takeProfitMode, takeProfitValue } =
    params.definition.riskConfig;

  let stopDistance: number | null = null;
  if (stopLossMode === "atr_multiple") {
    if (params.atr === null || params.atr <= 0) return null;
    stopDistance = params.atr * stopLossValue;
  } else if (stopLossMode === "pips") {
    stopDistance = spec.pipSize * stopLossValue;
  } else if (stopLossMode === "percent") {
    stopDistance = params.entryPrice * (stopLossValue / 100);
  }

  if (stopDistance === null || stopDistance <= 0) return null;

  let tpDistance: number | null = null;
  if (takeProfitMode === "risk_reward") {
    tpDistance = stopDistance * takeProfitValue;
  } else if (takeProfitMode === "atr_multiple") {
    if (params.atr === null || params.atr <= 0) return null;
    tpDistance = params.atr * takeProfitValue;
  } else if (takeProfitMode === "pips") {
    tpDistance = spec.pipSize * takeProfitValue;
  }

  if (tpDistance === null || tpDistance <= 0) return null;

  const stopLoss =
    params.direction === "long"
      ? params.entryPrice - stopDistance
      : params.entryPrice + stopDistance;
  const takeProfit =
    params.direction === "long"
      ? params.entryPrice + tpDistance
      : params.entryPrice - tpDistance;

  if (stopLoss <= 0 || takeProfit <= 0) return null;
  return { stopLoss, takeProfit };
}

export function buildIndicatorSnapshotAt(
  barIndex: number,
  candles: Candle[],
  bundle: IndicatorSeriesBundle
): Record<string, number | null> {
  return {
    close: candles[barIndex]?.close ?? null,
    ema9: bundle.ema9[barIndex] ?? null,
    ema20: bundle.ema20[barIndex] ?? null,
    ema50: bundle.ema50[barIndex] ?? null,
    ema200: bundle.ema200[barIndex] ?? null,
    rsi14: bundle.rsi14[barIndex] ?? null,
    macdHistogram: bundle.macd.histogram[barIndex] ?? null,
    atr14: bundle.atr14[barIndex] ?? null,
    adx14: bundle.adx14.adx[barIndex] ?? null,
  };
}
