import type { InstrumentSymbol, MarketDataProviderId, Timeframe } from "./market";

export interface ChartSettings {
  showVolume: boolean;
  showGrid: boolean;
  defaultOverlays: string[];
  candleStyle: "solid" | "hollow_off";
}

export interface RiskSettings {
  accountBalance: number;
  riskPerTradePct: number;
  defaultStopLossPips: number;
  defaultTakeProfitRR: number;
  maxDailyRiskPct: number;
  maxOpenPositions: number;
}

export interface NotificationSettings {
  emailEnabled: boolean;
  telegramEnabled: boolean;
  telegramChatId: string;
  includeAiSummary: boolean;
}

export interface UserProfile {
  id: string;
  displayName: string;
  defaultInstrument: InstrumentSymbol;
  defaultTimeframe: Timeframe;
  timezone: string;
  preferredProvider: MarketDataProviderId;
  chartSettings: ChartSettings;
  riskSettings: RiskSettings;
  notificationSettings?: NotificationSettings;
  createdAt: string;
  updatedAt: string;
}

export interface WatchlistItem {
  id: string;
  symbol: InstrumentSymbol;
  displayOrder: number;
  notes: string;
  createdAt: string;
}

export type JournalOutcome = "open" | "win" | "loss" | "breakeven" | "cancelled";

export interface TradeJournalEntry {
  id: string;
  symbol: InstrumentSymbol;
  direction: "long" | "short";
  timeframe: Timeframe;
  strategyId: string | null;
  entryTime: string;
  exitTime: string | null;
  entryPrice: number;
  exitPrice: number | null;
  stopLoss: number;
  takeProfit: number;
  positionSize: number;
  riskAmount: number;
  riskPct: number;
  outcome: JournalOutcome;
  pnl: number | null;
  rMultiple: number | null;
  notes: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AlertConfigRecord {
  id: string;
  strategyId: string | null;
  strategyVersionId: string | null;
  name: string;
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  verifiedBacktestId: string | null;
  requireClosedCandle: boolean;
  isActive: boolean;
  lastEvaluatedAt: string | null;
  lastStatusNote: string;
  createdAt: string;
  updatedAt: string;
}

export type SignalType =
  | "potential_bullish"
  | "potential_bearish"
  | "entry_met"
  | "stop_loss"
  | "take_profit"
  | "invalidation";

export interface SignalEventRecord {
  id: string;
  alertConfigId: string;
  strategyVersionId: string | null;
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  provider: MarketDataProviderId;
  signalType: SignalType;
  direction: "long" | "short";
  candleTimestamp: string;
  entryReference: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
  strategyVersionNumber: number;
  indicatorValues: Record<string, number | null>;
  reason: string;
  status: "active" | "acknowledged" | "invalidated" | "expired";
  createdAt: string;
}

export interface AnalysisRecord {
  id: string;
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  provider: string;
  analysisType: "technical" | "ai_summary" | "backtest_review";
  candleCount: number;
  lastCandleTime: string | null;
  summary: Record<string, unknown>;
  aiReport: string | null;
  aiModel: string | null;
  createdAt: string;
}

export interface AppSystemStatus {
  supabaseConfigured: boolean;
  marketDataConfigured: boolean;
  activeProvider: MarketDataProviderId;
  configuredProviders: MarketDataProviderId[];
  aiConfigured: boolean;
  aiProvider: string | null;
  serverTimeUtc: string;
}
