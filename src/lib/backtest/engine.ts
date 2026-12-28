import crypto from "crypto";
import { getInstrumentSpec } from "@/lib/constants/instruments";
import { calculateAllIndicators } from "@/lib/indicators";
import { detectMissingCandleWarnings } from "@/lib/market-data/normalize";
import {
  buildIndicatorSnapshotAt,
  computeStopAndTargetPrices,
  evaluateRuleSetAt,
  isBarInAllowedSessions,
} from "@/lib/strategy/engine";
import { calculatePositionSize } from "@/lib/strategy/position-sizing";
import type {
  BacktestConfig,
  BacktestMetrics,
  BacktestRunResult,
  BacktestTrade,
  DirectionBreakdown,
  EquityPoint,
  MonthlyReturn,
} from "@/types/backtest";
import type { Candle, MarketDataProviderId } from "@/types/market";
import type { StrategyDefinition } from "@/types/strategy";

interface OpenPosition {
  direction: "long" | "short";
  entryBarIndex: number;
  entryTime: string;
  entryTimeUnix: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  positionSizeUnits: number;
  standardLots: number;
  riskAmount: number;
  entryReason: string;
  indicatorSnapshot: Record<string, number | null>;
}

function computeBreakdown(trades: BacktestTrade[]): DirectionBreakdown {
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);
  const grossProfit = wins.reduce((acc, t) => acc + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((acc, t) => acc + t.pnl, 0));
  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
    netPnl: trades.reduce((acc, t) => acc + t.pnl, 0),
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? null : 0,
  };
}

function computeMetrics(
  trades: BacktestTrade[],
  initialCapital: number,
  maxDrawdownAmount: number,
  maxDrawdownPct: number
): BacktestMetrics {
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);
  const breakeven = trades.filter((t) => t.pnl === 0);

  const grossProfit = wins.reduce((acc, t) => acc + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((acc, t) => acc + t.pnl, 0));
  const netPnl = grossProfit - grossLoss;
  const avgWin = wins.length > 0 ? grossProfit / wins.length : 0;
  const avgLoss = losses.length > 0 ? grossLoss / losses.length : 0;

  const avgRewardRisk = avgLoss > 0 ? avgWin / avgLoss : null;
  const expectancy = trades.length > 0 ? netPnl / trades.length : 0;
  const expectancyR =
    trades.length > 0
      ? trades.reduce((acc, t) => acc + t.rMultiple, 0) / trades.length
      : 0;
  const avgTradeDurationBars =
    trades.length > 0
      ? trades.reduce((acc, t) => acc + t.barsHeld, 0) / trades.length
      : 0;

  return {
    totalTrades: trades.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    breakevenTrades: breakeven.length,
    winRate: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
    netPnl,
    netReturnPct: initialCapital > 0 ? (netPnl / initialCapital) * 100 : 0,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? null : 0,
    avgRewardRisk,
    maxDrawdownAmount,
    maxDrawdownPct,
    expectancy,
    expectancyR,
    avgTradeDurationBars,
    ambiguousBarCount: trades.filter((t) => t.exitReason === "ambiguous_sl_first").length,
    longStats: computeBreakdown(trades.filter((t) => t.direction === "long")),
    shortStats: computeBreakdown(trades.filter((t) => t.direction === "short")),
  };
}

function runCoreSimulation(
  candles: Candle[],
  definition: StrategyDefinition,
  config: BacktestConfig
): {
  trades: BacktestTrade[];
  equityCurve: EquityPoint[];
  monthlyReturns: MonthlyReturn[];
  metrics: BacktestMetrics;
} {
  const spec = getInstrumentSpec(config.symbol);
  const bundle = calculateAllIndicators(candles);
  const spreadPrice = config.spreadPips * spec.pipSize;
  const slippagePrice = config.slippagePips * spec.pipSize;

  let equity = config.initialCapital;
  let peakEquity = equity;
  let maxDrawdownAmount = 0;
  let maxDrawdownPct = 0;

  let position: OpenPosition | null = null;
  let pendingEntry: {
    direction: "long" | "short";
    reason: string;
    atrAtSignal: number | null;
    snapshot: Record<string, number | null>;
  } | null = null;

  const trades: BacktestTrade[] = [];
  const equityCurve: EquityPoint[] = [];

  const priceToUsd = (priceDelta: number, refPrice: number, units: number) => {
    const conv = spec.quote === "USD" ? 1 : 1 / refPrice;
    return priceDelta * units * conv;
  };

  const closePosition = (
    exitBarIndex: number,
    rawExitPrice: number,
    exitReason: BacktestTrade["exitReason"]
  ) => {
    if (!position) return;
    const bar = candles[exitBarIndex];

    // Apply conservative adverse slippage on stop exits / market exits
    const exitPrice =
      position.direction === "long"
        ? rawExitPrice - slippagePrice
        : rawExitPrice + slippagePrice;

    const delta =
      position.direction === "long"
        ? exitPrice - position.entryPrice
        : position.entryPrice - exitPrice;

    const grossPnl = priceToUsd(delta, exitPrice, position.positionSizeUnits);
    const commissionCost = config.commissionPerLot * position.standardLots;
    const netPnl = grossPnl - commissionCost;

    equity += netPnl;
    const rMultiple = position.riskAmount > 0 ? netPnl / position.riskAmount : 0;

    trades.push({
      id: crypto.randomUUID(),
      direction: position.direction,
      entryTime: position.entryTime,
      entryTimeUnix: position.entryTimeUnix,
      entryPrice: position.entryPrice,
      exitTime: bar.openTimeIso,
      exitTimeUnix: bar.time,
      exitPrice,
      stopLoss: position.stopLoss,
      takeProfit: position.takeProfit,
      positionSize: position.standardLots,
      riskAmount: position.riskAmount,
      pnl: netPnl,
      rMultiple,
      exitReason,
      barsHeld: Math.max(1, exitBarIndex - position.entryBarIndex),
      entryReason: position.entryReason,
      indicatorSnapshot: position.indicatorSnapshot,
    });

    position = null;
  };

  for (let i = 0; i < candles.length; i += 1) {
    const bar = candles[i];

    // 1. Execute queued next-bar-open entry (strictly zero lookahead: decided on bar i-1 close)
    if (!position && pendingEntry) {
      const sideOffset = spreadPrice / 2 + slippagePrice;
      const entryPrice =
        pendingEntry.direction === "long"
          ? bar.open + sideOffset
          : bar.open - sideOffset;

      const levels = computeStopAndTargetPrices({
        symbol: config.symbol,
        direction: pendingEntry.direction,
        entryPrice,
        atr: pendingEntry.atrAtSignal,
        definition,
      });

      if (levels) {
        const sizing = calculatePositionSize({
          accountBalance: equity,
          riskPerTradePct: config.riskPerTradePct,
          entryPrice,
          stopLossPrice: levels.stopLoss,
          symbol: config.symbol,
        });

        if (sizing.units > 0 && sizing.riskAmount > 0) {
          position = {
            direction: pendingEntry.direction,
            entryBarIndex: i,
            entryTime: bar.openTimeIso,
            entryTimeUnix: bar.time,
            entryPrice,
            stopLoss: levels.stopLoss,
            takeProfit: levels.takeProfit,
            positionSizeUnits: sizing.units,
            standardLots: sizing.standardLots,
            riskAmount: sizing.riskAmount,
            entryReason: pendingEntry.reason,
            indicatorSnapshot: pendingEntry.snapshot,
          };
        }
      }
      pendingEntry = null;
    }

    // 2. Manage open position against current candle OHLC
    if (position) {
      const hitStop =
        position.direction === "long"
          ? bar.low <= position.stopLoss
          : bar.high >= position.stopLoss;
      const hitTarget =
        position.direction === "long"
          ? bar.high >= position.takeProfit
          : bar.low <= position.takeProfit;

      if (hitStop && hitTarget) {
        // Both SL and TP fall inside the same bar; intrabar order is unknown.
        // Conservative assumption: stop loss was hit first.
        closePosition(i, position.stopLoss, "ambiguous_sl_first");
      } else if (hitStop) {
        closePosition(i, position.stopLoss, "stop_loss");
      } else if (hitTarget) {
        closePosition(i, position.takeProfit, "take_profit");
      } else {
        // Check signal exit rule strictly using bar i close
        const exitRules =
          position.direction === "long"
            ? definition.exitRules.long
            : definition.exitRules.short;
        if (exitRules.length > 0) {
          const exitCheck = evaluateRuleSetAt(exitRules, i, candles, bundle);
          if (exitCheck.matched) {
            closePosition(i, bar.close, "signal_exit");
          }
        }
      }
    }

    // 3. Evaluate entry rules on bar i close; fill on bar i+1 open (no lookahead!)
    if (!position && i < candles.length - 1) {
      if (isBarInAllowedSessions(bar.openTimeIso, definition.allowedSessions)) {
        const allowLong =
          definition.directionMode === "long" || definition.directionMode === "both";
        const allowShort =
          definition.directionMode === "short" || definition.directionMode === "both";

        const longRes = allowLong
          ? evaluateRuleSetAt(definition.entryRules.long, i, candles, bundle)
          : { matched: false, reasons: [] };
        const shortRes = allowShort
          ? evaluateRuleSetAt(definition.entryRules.short, i, candles, bundle)
          : { matched: false, reasons: [] };

        if (longRes.matched && !shortRes.matched) {
          pendingEntry = {
            direction: "long",
            reason: longRes.reasons.join(" + "),
            atrAtSignal: bundle.atr14[i],
            snapshot: buildIndicatorSnapshotAt(i, candles, bundle),
          };
        } else if (shortRes.matched && !longRes.matched) {
          pendingEntry = {
            direction: "short",
            reason: shortRes.reasons.join(" + "),
            atrAtSignal: bundle.atr14[i],
            snapshot: buildIndicatorSnapshotAt(i, candles, bundle),
          };
        }
      }
    }

    // Track equity curve & drawdown
    if (equity > peakEquity) peakEquity = equity;
    const ddAmount = peakEquity - equity;
    const ddPct = peakEquity > 0 ? (ddAmount / peakEquity) * 100 : 0;
    if (ddAmount > maxDrawdownAmount) maxDrawdownAmount = ddAmount;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    equityCurve.push({
      time: bar.openTimeIso,
      timeUnix: bar.time,
      equity,
      drawdownAmount: ddAmount,
      drawdownPct: ddPct,
    });
  }

  // Close any open position cleanly at end of available historical candles
  if (position && candles.length > 0) {
    closePosition(candles.length - 1, candles[candles.length - 1].close, "end_of_data");
    const lastEq = equityCurve[equityCurve.length - 1];
    if (lastEq) {
      lastEq.equity = equity;
      if (equity > peakEquity) peakEquity = equity;
      const ddAmount = peakEquity - equity;
      const ddPct = peakEquity > 0 ? (ddAmount / peakEquity) * 100 : 0;
      lastEq.drawdownAmount = ddAmount;
      lastEq.drawdownPct = ddPct;
      if (ddAmount > maxDrawdownAmount) maxDrawdownAmount = ddAmount;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
    }
  }

  // Aggregate monthly returns
  const monthMap = new Map<string, { pnl: number; trades: number }>();
  for (const t of trades) {
    const month = t.exitTime.slice(0, 7);
    const curr = monthMap.get(month) ?? { pnl: 0, trades: 0 };
    curr.pnl += t.pnl;
    curr.trades += 1;
    monthMap.set(month, curr);
  }
  const monthlyReturns: MonthlyReturn[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      pnl: v.pnl,
      returnPct: config.initialCapital > 0 ? (v.pnl / config.initialCapital) * 100 : 0,
      trades: v.trades,
    }));

  const metrics = computeMetrics(
    trades,
    config.initialCapital,
    maxDrawdownAmount,
    maxDrawdownPct
  );

  return { trades, equityCurve, monthlyReturns, metrics };
}

/**
 * Execute a deterministic, zero-lookahead historical backtest on genuine candles.
 */
export function runHistoricalBacktest(params: {
  candles: Candle[];
  provider: MarketDataProviderId;
  definition: StrategyDefinition;
  config: BacktestConfig;
}): BacktestRunResult {
  const { candles, provider, definition, config } = params;

  if (candles.length < 60) {
    throw new Error(
      `Insufficient historical candles for backtesting (${candles.length} provided; minimum 60 required).`
    );
  }

  const ordered = [...candles].sort((a, b) => a.time - b.time);
  const full = runCoreSimulation(ordered, definition, config);

  // Optional out-of-sample split (evaluates final X% independently)
  let outOfSampleMetrics: BacktestMetrics | null = null;
  if (config.outOfSampleSplitPct && config.outOfSampleSplitPct > 0) {
    const splitIdx = Math.floor(
      ordered.length * (1 - config.outOfSampleSplitPct / 100)
    );
    const oosSlice = ordered.slice(splitIdx);
    if (oosSlice.length >= 60) {
      outOfSampleMetrics = runCoreSimulation(oosSlice, definition, config).metrics;
    }
  }

  // Optional walk-forward fold summary
  let walkForwardSummary: BacktestRunResult["walkForwardSummary"] | undefined;
  if (config.walkForwardFolds && config.walkForwardFolds >= 2) {
    const folds = Math.min(config.walkForwardFolds, 6);
    const foldSize = Math.floor(ordered.length / folds);
    if (foldSize >= 60) {
      walkForwardSummary = [];
      for (let f = 0; f < folds; f += 1) {
        const start = f * foldSize;
        const end = f === folds - 1 ? ordered.length : start + foldSize;
        const slice = ordered.slice(start, end);
        const sim = runCoreSimulation(slice, definition, config);
        walkForwardSummary.push({
          fold: f + 1,
          startDate: slice[0].openTimeIso,
          endDate: slice[slice.length - 1].openTimeIso,
          trades: sim.metrics.totalTrades,
          netPnl: sim.metrics.netPnl,
          winRate: sim.metrics.winRate,
          profitFactor: sim.metrics.profitFactor,
          maxDrawdownPct: sim.metrics.maxDrawdownPct,
        });
      }
    }
  }

  const sampleWarning =
    full.metrics.totalTrades < 30
      ? `Small sample warning: ${full.metrics.totalTrades} trades executed. Statistical reliability is low below 30 trades; do not treat these results as proof of profitability.`
      : null;

  return {
    id: crypto.randomUUID(),
    strategyId: config.strategyId ?? null,
    strategyVersionId: config.strategyVersionId ?? null,
    strategyName: config.strategyName,
    strategyVersionNumber: config.strategyVersionNumber,
    symbol: config.symbol,
    timeframe: config.timeframe,
    provider,
    startDate: ordered[0].openTimeIso,
    endDate: ordered[ordered.length - 1].openTimeIso,
    initialCapital: config.initialCapital,
    riskPerTradePct: config.riskPerTradePct,
    spreadPips: config.spreadPips,
    commissionPerLot: config.commissionPerLot,
    slippagePips: config.slippagePips,
    executionAssumption: config.executionAssumption,
    candleCount: ordered.length,
    missingCandleWarnings: detectMissingCandleWarnings(ordered, config.timeframe),
    metrics: full.metrics,
    equityCurve: full.equityCurve,
    monthlyReturns: full.monthlyReturns,
    trades: full.trades,
    isOutOfSample: false,
    walkForwardFold: null,
    sampleWarning,
    outOfSampleMetrics,
    walkForwardSummary,
    createdAt: new Date().toISOString(),
  };
}
