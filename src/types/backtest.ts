import type { InstrumentSymbol, MarketDataProviderId, Timeframe } from "./market";

export type ExecutionAssumption = "conservative_sl_first" | "next_bar_open";

export type BacktestExitReason =
  | "stop_loss"
  | "take_profit"
  | "signal_exit"
  | "end_of_data"
  | "ambiguous_sl_first";

export interface BacktestTrade {
  id: string;
  direction: "long" | "short";
  entryTime: string;
  entryTimeUnix: number;
  entryPrice: number;
  exitTime: string;
  exitTimeUnix: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  positionSize: number; // in units (or lots where labeled)
  riskAmount: number;
  pnl: number;
  rMultiple: number;
  exitReason: BacktestExitReason;
  barsHeld: number;
  entryReason: string;
  indicatorSnapshot: Record<string, number | null>;
}

export interface EquityPoint {
  time: string;
  timeUnix: number;
  equity: number;
  drawdownPct: number;
  drawdownAmount: number;
}

export interface MonthlyReturn {
  month: string; // YYYY-MM
  pnl: number;
  returnPct: number;
  trades: number;
}

export interface DirectionBreakdown {
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  profitFactor: number | null;
}

export interface BacktestMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  winRate: number; // 0..100
  netPnl: number;
  netReturnPct: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number | null;
  avgRewardRisk: number | null;
  maxDrawdownAmount: number;
  maxDrawdownPct: number;
  expectancy: number;
  expectancyR: number;
  avgTradeDurationBars: number;
  ambiguousBarCount: number;
  longStats: DirectionBreakdown;
  shortStats: DirectionBreakdown;
}

export interface BacktestConfig {
  strategyId?: string;
  strategyVersionId?: string;
  strategyName: string;
  strategyVersionNumber: number;
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  provider?: MarketDataProviderId;
  startDate?: string; // ISO UTC
  endDate?: string; // ISO UTC
  initialCapital: number;
  riskPerTradePct: number;
  spreadPips: number;
  commissionPerLot: number;
  slippagePips: number;
  executionAssumption: ExecutionAssumption;
  outOfSampleSplitPct?: number; // e.g. 30 means last 30% evaluated as OOS
  walkForwardFolds?: number; // optional k-fold split
}

export interface BacktestRunResult {
  id: string;
  strategyId: string | null;
  strategyVersionId: string | null;
  strategyName: string;
  strategyVersionNumber: number;
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  provider: MarketDataProviderId;
  startDate: string;
  endDate: string;
  initialCapital: number;
  riskPerTradePct: number;
  spreadPips: number;
  commissionPerLot: number;
  slippagePips: number;
  executionAssumption: ExecutionAssumption;
  candleCount: number;
  missingCandleWarnings: string[];
  metrics: BacktestMetrics;
  equityCurve: EquityPoint[];
  monthlyReturns: MonthlyReturn[];
  trades: BacktestTrade[];
  isOutOfSample: boolean;
  walkForwardFold: number | null;
  sampleWarning: string | null;
  outOfSampleMetrics?: BacktestMetrics | null;
  walkForwardSummary?: Array<{
    fold: number;
    startDate: string;
    endDate: string;
    trades: number;
    netPnl: number;
    winRate: number;
    profitFactor: number | null;
    maxDrawdownPct: number;
  }>;
  createdAt: string;
}
