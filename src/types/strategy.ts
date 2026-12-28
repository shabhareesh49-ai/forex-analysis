import type { Timeframe } from "./market";

export type TradingSession = "asian" | "london" | "new_york";

export type IndicatorId =
  | "ema_9"
  | "ema_20"
  | "ema_50"
  | "ema_200"
  | "sma_20"
  | "rsi_14"
  | "macd_line"
  | "macd_signal"
  | "macd_histogram"
  | "bb_upper"
  | "bb_middle"
  | "bb_lower"
  | "atr_14"
  | "adx_14"
  | "plus_di"
  | "minus_di"
  | "stoch_rsi_k"
  | "stoch_rsi_d"
  | "vwap"
  | "close"
  | "open"
  | "high"
  | "low";

export type RuleOperator =
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "crosses_above"
  | "crosses_below";

export type RuleOperand =
  | { kind: "indicator"; id: IndicatorId }
  | { kind: "value"; value: number };

export interface StrategyRuleCondition {
  id: string;
  left: IndicatorId;
  operator: RuleOperator;
  right: RuleOperand;
  description?: string;
}

export type StopLossMode = "atr_multiple" | "pips" | "percent";
export type TakeProfitMode = "risk_reward" | "atr_multiple" | "pips";

export interface StrategyRiskConfig {
  stopLossMode: StopLossMode;
  stopLossValue: number;
  takeProfitMode: TakeProfitMode;
  takeProfitValue: number;
  riskPerTradePct: number;
}

export interface StrategyIndicatorSetting {
  id: string;
  type: "ema" | "sma" | "rsi" | "macd" | "bb" | "atr" | "adx" | "stoch_rsi" | "vwap";
  params: Record<string, number>;
  enabled: boolean;
}

export interface StrategyDefinition {
  timeframe: Timeframe;
  directionMode: "long" | "short" | "both";
  allowedSessions: TradingSession[];
  indicators: StrategyIndicatorSetting[];
  entryRules: {
    long: StrategyRuleCondition[];
    short: StrategyRuleCondition[];
  };
  exitRules: {
    long: StrategyRuleCondition[];
    short: StrategyRuleCondition[];
  };
  riskConfig: StrategyRiskConfig;
}

export interface StrategyVersionRecord {
  id: string;
  strategyId: string;
  versionNumber: number;
  definition: StrategyDefinition;
  changeNote: string;
  createdAt: string;
}

export interface StrategyRecord {
  id: string;
  name: string;
  description: string;
  currentVersion: number;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  versions?: StrategyVersionRecord[];
}
