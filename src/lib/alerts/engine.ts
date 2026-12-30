import { calculateAllIndicators } from "@/lib/indicators";
import { isDataStale } from "@/lib/market-data/normalize";
import {
  buildIndicatorSnapshotAt,
  computeStopAndTargetPrices,
  evaluateRuleSetAt,
  isBarInAllowedSessions,
} from "@/lib/strategy/engine";
import type { SignalType } from "@/types/domain";
import type { Candle, InstrumentSymbol, MarketDataProviderId, Timeframe } from "@/types/market";
import type { StrategyDefinition } from "@/types/strategy";

export interface EvaluatedSignalCandidate {
  signalType: SignalType;
  direction: "long" | "short";
  candleTimestamp: string;
  entryReference: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
  indicatorValues: Record<string, number | null>;
  reason: string;
  provider: MarketDataProviderId;
}

export interface SignalEvaluationResult {
  emitted: EvaluatedSignalCandidate[];
  skippedReason: string | null;
}

/**
 * Evaluates strictly closed candles against a strategy definition.
 * Refuses to emit signals if data is stale, insufficient, or incomplete.
 */
export function evaluateStrategyForAlert(params: {
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  provider: MarketDataProviderId;
  candles: Candle[];
  definition: StrategyDefinition;
  requireClosedCandle: boolean;
  verifiedBacktestId: string | null;
  nowMs?: number;
}): SignalEvaluationResult {
  if (!params.verifiedBacktestId) {
    return {
      emitted: [],
      skippedReason:
        "Alert gate blocked: no completed historical backtest is linked to this alert.",
    };
  }

  const eligibleCandles = params.requireClosedCandle
    ? params.candles.filter((c) => c.isClosed)
    : params.candles;

  if (eligibleCandles.length < 60) {
    return {
      emitted: [],
      skippedReason: `Insufficient closed candle history (${eligibleCandles.length}; minimum 60 required).`,
    };
  }

  const lastCandle = eligibleCandles[eligibleCandles.length - 1];
  if (isDataStale(lastCandle.openTimeIso, params.timeframe, params.nowMs)) {
    return {
      emitted: [],
      skippedReason: `Market data is stale (last candle: ${lastCandle.openTimeIso}).`,
    };
  }

  if (!isBarInAllowedSessions(lastCandle.openTimeIso, params.definition.allowedSessions)) {
    return {
      emitted: [],
      skippedReason: "Latest candle is outside configured UTC trading sessions.",
    };
  }

  const bundle = calculateAllIndicators(eligibleCandles);
  const lastIndex = eligibleCandles.length - 1;
  const atr = bundle.atr14[lastIndex];
  const snapshot = buildIndicatorSnapshotAt(lastIndex, eligibleCandles, bundle);
  const emitted: EvaluatedSignalCandidate[] = [];

  const checkSide = (direction: "long" | "short") => {
    const allowed =
      params.definition.directionMode === "both" ||
      params.definition.directionMode === direction;
    if (!allowed) return;

    const rules =
      direction === "long"
        ? params.definition.entryRules.long
        : params.definition.entryRules.short;
    const match = evaluateRuleSetAt(rules, lastIndex, eligibleCandles, bundle);
    if (!match.matched) return;

    const levels = computeStopAndTargetPrices({
      symbol: params.symbol,
      direction,
      entryPrice: lastCandle.close,
      atr,
      definition: params.definition,
    });
    if (!levels) return;

    const risk = Math.abs(lastCandle.close - levels.stopLoss);
    const reward = Math.abs(levels.takeProfit - lastCandle.close);
    const riskReward = risk > 0 ? reward / risk : 0;

    emitted.push({
      signalType: "entry_met",
      direction,
      candleTimestamp: lastCandle.openTimeIso,
      entryReference: lastCandle.close,
      stopLoss: levels.stopLoss,
      takeProfit: levels.takeProfit,
      riskReward,
      indicatorValues: snapshot,
      reason: `Entry condition met (closed candle): ${match.reasons.join(" + ")}`,
      provider: params.provider,
    });
  };

  const checkExitSide = (direction: "long" | "short") => {
    const allowed =
      params.definition.directionMode === "both" ||
      params.definition.directionMode === direction;
    if (!allowed) return;

    const exitRules =
      direction === "long"
        ? params.definition.exitRules.long
        : params.definition.exitRules.short;
    if (!exitRules || exitRules.length === 0) return;

    const match = evaluateRuleSetAt(exitRules, lastIndex, eligibleCandles, bundle);
    if (!match.matched) return;

    const fallbackLevels = computeStopAndTargetPrices({
      symbol: params.symbol,
      direction,
      entryPrice: lastCandle.close,
      atr,
      definition: params.definition,
    });

    emitted.push({
      signalType: "invalidation",
      direction,
      candleTimestamp: lastCandle.openTimeIso,
      entryReference: lastCandle.close,
      stopLoss: fallbackLevels?.stopLoss ?? lastCandle.close,
      takeProfit: fallbackLevels?.takeProfit ?? lastCandle.close,
      riskReward: 0,
      indicatorValues: snapshot,
      reason: `Exit/close condition met (closed candle): ${match.reasons.join(" + ")}`,
      provider: params.provider,
    });
  };

  checkSide("long");
  checkSide("short");
  checkExitSide("long");
  checkExitSide("short");

  return {
    emitted,
    skippedReason:
      emitted.length === 0
        ? "No strategy entry or exit conditions met on latest closed candle."
        : null,
  };
}
