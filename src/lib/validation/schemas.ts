import { z } from "zod";
import {
  MARKET_DATA_PROVIDERS,
  SUPPORTED_INSTRUMENTS,
  SUPPORTED_TIMEFRAMES,
} from "@/types/market";

export const instrumentSchema = z.enum(SUPPORTED_INSTRUMENTS);
export const timeframeSchema = z.enum(SUPPORTED_TIMEFRAMES);
export const providerSchema = z.enum(MARKET_DATA_PROVIDERS);
export const tradingSessionSchema = z.enum(["asian", "london", "new_york"]);

export const indicatorIdSchema = z.enum([
  "ema_9",
  "ema_20",
  "ema_50",
  "ema_200",
  "sma_20",
  "rsi_14",
  "macd_line",
  "macd_signal",
  "macd_histogram",
  "bb_upper",
  "bb_middle",
  "bb_lower",
  "atr_14",
  "adx_14",
  "plus_di",
  "minus_di",
  "stoch_rsi_k",
  "stoch_rsi_d",
  "vwap",
  "close",
  "open",
  "high",
  "low",
]);

export const ruleOperatorSchema = z.enum([
  "gt",
  "gte",
  "lt",
  "lte",
  "crosses_above",
  "crosses_below",
]);

export const ruleOperandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("indicator"), id: indicatorIdSchema }),
  z.object({ kind: z.literal("value"), value: z.number().finite() }),
]);

export const ruleConditionSchema = z.object({
  id: z.string().min(1).max(80),
  left: indicatorIdSchema,
  operator: ruleOperatorSchema,
  right: ruleOperandSchema,
  description: z.string().max(240).optional(),
});

export const strategyRiskConfigSchema = z.object({
  stopLossMode: z.enum(["atr_multiple", "pips", "percent"]),
  stopLossValue: z.number().finite().positive().max(10000),
  takeProfitMode: z.enum(["risk_reward", "atr_multiple", "pips"]),
  takeProfitValue: z.number().finite().positive().max(10000),
  riskPerTradePct: z.number().finite().positive().max(10),
});

export const strategyIndicatorSettingSchema = z.object({
  id: z.string().min(1).max(60),
  type: z.enum(["ema", "sma", "rsi", "macd", "bb", "atr", "adx", "stoch_rsi", "vwap"]),
  params: z.record(z.string(), z.number().finite()),
  enabled: z.boolean(),
});

export const strategyDefinitionSchema = z.object({
  timeframe: timeframeSchema,
  directionMode: z.enum(["long", "short", "both"]),
  allowedSessions: z.array(tradingSessionSchema).min(1),
  indicators: z.array(strategyIndicatorSettingSchema),
  entryRules: z.object({
    long: z.array(ruleConditionSchema),
    short: z.array(ruleConditionSchema),
  }),
  exitRules: z.object({
    long: z.array(ruleConditionSchema),
    short: z.array(ruleConditionSchema),
  }),
  riskConfig: strategyRiskConfigSchema,
});

export const createStrategySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).default(""),
  definition: strategyDefinitionSchema,
  changeNote: z.string().trim().max(240).default("Initial version"),
});

export const updateStrategySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  isArchived: z.boolean().optional(),
  definition: strategyDefinitionSchema.optional(),
  changeNote: z.string().trim().max(240).optional(),
});

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().max(80).optional(),
  defaultInstrument: instrumentSchema.optional(),
  defaultTimeframe: timeframeSchema.optional(),
  timezone: z.string().trim().min(1).max(60).optional(),
  preferredProvider: providerSchema.optional(),
  chartSettings: z
    .object({
      showVolume: z.boolean(),
      showGrid: z.boolean(),
      defaultOverlays: z.array(z.string().max(32)),
      candleStyle: z.enum(["solid", "hollow_off"]),
    })
    .optional(),
  riskSettings: z
    .object({
      accountBalance: z.number().finite().positive().max(100000000),
      riskPerTradePct: z.number().finite().positive().max(10),
      defaultStopLossPips: z.number().finite().positive().max(5000),
      defaultTakeProfitRR: z.number().finite().positive().max(25),
      maxDailyRiskPct: z.number().finite().positive().max(50),
      maxOpenPositions: z.number().int().positive().max(50),
    })
    .optional(),
  notificationSettings: z
    .object({
      emailEnabled: z.boolean(),
      telegramEnabled: z.boolean(),
      telegramChatId: z.string().trim().max(64),
      includeAiSummary: z.boolean(),
    })
    .optional(),
});

export const watchlistAddSchema = z.object({
  symbol: instrumentSchema,
  notes: z.string().max(240).optional(),
});

export const journalCreateSchema = z.object({
  symbol: instrumentSchema,
  direction: z.enum(["long", "short"]),
  timeframe: timeframeSchema.default("1h"),
  strategyId: z.uuid().nullable().optional(),
  entryTime: z.string().min(1),
  exitTime: z.string().nullable().optional(),
  entryPrice: z.number().finite().positive(),
  exitPrice: z.number().finite().positive().nullable().optional(),
  stopLoss: z.number().finite().positive(),
  takeProfit: z.number().finite().positive(),
  positionSize: z.number().finite().positive(),
  riskAmount: z.number().finite().nonnegative().default(0),
  riskPct: z.number().finite().nonnegative().max(100).default(0),
  outcome: z.enum(["open", "win", "loss", "breakeven", "cancelled"]).default("open"),
  pnl: z.number().finite().nullable().optional(),
  rMultiple: z.number().finite().nullable().optional(),
  notes: z.string().max(4000).default(""),
  tags: z.array(z.string().trim().max(40)).max(20).default([]),
});

export const journalUpdateSchema = journalCreateSchema.partial();

export const backtestRequestSchema = z.object({
  strategyId: z.uuid().optional(),
  strategyVersionId: z.uuid().optional(),
  strategyName: z.string().trim().min(1).max(120).optional(),
  strategyVersionNumber: z.number().int().positive().optional(),
  definition: strategyDefinitionSchema.optional(),
  symbol: instrumentSchema,
  timeframe: timeframeSchema,
  provider: providerSchema.optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  limit: z.number().int().min(100).max(5000).default(500),
  initialCapital: z.number().finite().positive().max(100000000).default(10000),
  riskPerTradePct: z.number().finite().positive().max(10).default(1),
  spreadPips: z.number().finite().nonnegative().max(200).default(1.2),
  commissionPerLot: z.number().finite().nonnegative().max(500).default(0),
  slippagePips: z.number().finite().nonnegative().max(100).default(0.2),
  executionAssumption: z
    .enum(["conservative_sl_first", "next_bar_open"])
    .default("conservative_sl_first"),
  outOfSampleSplitPct: z.number().min(0).max(50).default(0),
  walkForwardFolds: z.number().int().min(0).max(6).default(0),
});

export const alertCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  strategyId: z.uuid().nullable().optional(),
  strategyVersionId: z.uuid().nullable().optional(),
  symbol: instrumentSchema,
  timeframe: timeframeSchema,
  verifiedBacktestId: z.uuid().nullable().optional(),
  requireClosedCandle: z.boolean().default(true),
  isActive: z.boolean().default(false),
});

export const alertUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  strategyVersionId: z.uuid().nullable().optional(),
  verifiedBacktestId: z.uuid().nullable().optional(),
  requireClosedCandle: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const aiAnalysisRequestSchema = z.object({
  symbol: instrumentSchema,
  timeframe: timeframeSchema,
  mode: z.enum(["market_summary", "backtest_review"]).default("market_summary"),
  backtestRunId: z.uuid().optional(),
  question: z.string().trim().max(500).optional(),
});
