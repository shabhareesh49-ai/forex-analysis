import { getInstrumentSpec } from "@/lib/constants/instruments";
import type { Candle, InstrumentSymbol } from "@/types/market";
import type { IndicatorSeriesBundle, LatestIndicatorSnapshot } from "./index";

export interface SwingPoint {
  index: number;
  time: string;
  price: number;
  type: "high" | "low";
}

export interface SupportResistanceLevel {
  price: number;
  kind: "support" | "resistance";
  touches: number;
  lastTouchTime: string;
}

export interface MarketStructureAnalysis {
  trend: "bullish" | "bearish" | "sideways" | "insufficient";
  trendStrength: "strong" | "moderate" | "weak" | "unknown";
  trendReasons: string[];
  volatilityRegime: "high" | "normal" | "low" | "unknown";
  atrPips: number | null;
  atrPercentile: number | null;
  breakout: {
    detected: boolean;
    direction: "bullish" | "bearish" | null;
    level: number | null;
    note: string;
  };
  pullback: {
    detected: boolean;
    direction: "bullish" | "bearish" | null;
    note: string;
  };
  swings: SwingPoint[];
  supportLevels: SupportResistanceLevel[];
  resistanceLevels: SupportResistanceLevel[];
}

/**
 * Causal swing detection: a pivot at `p` is only emitted if `strength` bars exist on both sides
 * within the already-available history [0..end].
 */
export function detectSwingPoints(candles: Candle[], strength = 3): SwingPoint[] {
  const swings: SwingPoint[] = [];
  if (candles.length < strength * 2 + 1) return swings;

  for (let p = strength; p < candles.length - strength; p += 1) {
    let isHigh = true;
    let isLow = true;
    const pivot = candles[p];

    for (let offset = 1; offset <= strength; offset += 1) {
      if (candles[p - offset].high >= pivot.high || candles[p + offset].high >= pivot.high) {
        isHigh = false;
      }
      if (candles[p - offset].low <= pivot.low || candles[p + offset].low <= pivot.low) {
        isLow = false;
      }
    }

    if (isHigh) {
      swings.push({ index: p, time: pivot.openTimeIso, price: pivot.high, type: "high" });
    }
    if (isLow) {
      swings.push({ index: p, time: pivot.openTimeIso, price: pivot.low, type: "low" });
    }
  }

  return swings;
}

function clusterLevels(
  points: SwingPoint[],
  tolerance: number,
  kind: "support" | "resistance"
): SupportResistanceLevel[] {
  if (points.length === 0) return [];
  const sorted = [...points].sort((a, b) => a.price - b.price);
  const clusters: Array<{ prices: number[]; lastTouchTime: string }> = [];

  for (const pt of sorted) {
    const existing = clusters.find((cl) => {
      const avg = cl.prices.reduce((acc, v) => acc + v, 0) / cl.prices.length;
      return Math.abs(pt.price - avg) <= tolerance;
    });
    if (existing) {
      existing.prices.push(pt.price);
      if (pt.time > existing.lastTouchTime) existing.lastTouchTime = pt.time;
    } else {
      clusters.push({ prices: [pt.price], lastTouchTime: pt.time });
    }
  }

  return clusters
    .map((cl) => ({
      price: cl.prices.reduce((acc, v) => acc + v, 0) / cl.prices.length,
      kind,
      touches: cl.prices.length,
      lastTouchTime: cl.lastTouchTime,
    }))
    .sort((a, b) => b.touches - a.touches || (b.lastTouchTime > a.lastTouchTime ? 1 : -1))
    .slice(0, 4);
}

export function analyzeMarketStructure(
  symbol: InstrumentSymbol,
  candles: Candle[],
  bundle: IndicatorSeriesBundle,
  snapshot: LatestIndicatorSnapshot
): MarketStructureAnalysis {
  if (candles.length < 25) {
    return {
      trend: "insufficient",
      trendStrength: "unknown",
      trendReasons: ["At least 25 candles are required for structure classification."],
      volatilityRegime: "unknown",
      atrPips: null,
      atrPercentile: null,
      breakout: { detected: false, direction: null, level: null, note: "Insufficient candles." },
      pullback: { detected: false, direction: null, note: "Insufficient candles." },
      swings: [],
      supportLevels: [],
      resistanceLevels: [],
    };
  }

  const last = candles[candles.length - 1];
  const spec = getInstrumentSpec(symbol);

  // Trend score from deterministic indicator alignment
  let score = 0;
  const trendReasons: string[] = [];

  if (snapshot.ema20 !== null && snapshot.ema50 !== null) {
    if (snapshot.ema20 > snapshot.ema50) {
      score += 1;
      trendReasons.push("EMA 20 is above EMA 50 (bullish alignment).");
    } else if (snapshot.ema20 < snapshot.ema50) {
      score -= 1;
      trendReasons.push("EMA 20 is below EMA 50 (bearish alignment).");
    }
  }

  if (snapshot.ema200 !== null) {
    if (last.close > snapshot.ema200) {
      score += 1;
      trendReasons.push("Close is above EMA 200.");
    } else if (last.close < snapshot.ema200) {
      score -= 1;
      trendReasons.push("Close is below EMA 200.");
    }
  }

  if (snapshot.macdHistogram !== null) {
    if (snapshot.macdHistogram > 0) {
      score += 0.5;
      trendReasons.push("MACD histogram is positive.");
    } else if (snapshot.macdHistogram < 0) {
      score -= 0.5;
      trendReasons.push("MACD histogram is negative.");
    }
  }

  if (snapshot.plusDi !== null && snapshot.minusDi !== null) {
    if (snapshot.plusDi > snapshot.minusDi) score += 0.5;
    else if (snapshot.minusDi > snapshot.plusDi) score -= 0.5;
  }

  const trend: MarketStructureAnalysis["trend"] =
    score >= 1.5 ? "bullish" : score <= -1.5 ? "bearish" : "sideways";

  const adx = snapshot.adx14;
  const trendStrength: MarketStructureAnalysis["trendStrength"] =
    adx === null ? "unknown" : adx >= 25 ? "strong" : adx >= 18 ? "moderate" : "weak";

  // Volatility regime from ATR percentile
  const atrHistory = bundle.atr14.filter((v): v is number => v !== null).slice(-120);
  const currentAtr = snapshot.atr14;
  let atrPercentile: number | null = null;
  let volatilityRegime: MarketStructureAnalysis["volatilityRegime"] = "unknown";
  if (currentAtr !== null && atrHistory.length >= 20) {
    const below = atrHistory.filter((v) => v <= currentAtr).length;
    atrPercentile = Math.round((below / atrHistory.length) * 100);
    volatilityRegime =
      atrPercentile >= 75 ? "high" : atrPercentile <= 25 ? "low" : "normal";
  }

  // Swings & S/R clusters
  const swings = detectSwingPoints(candles, 3);
  const tolerance = currentAtr !== null ? currentAtr * 0.45 : spec.pipSize * 12;
  const supportLevels = clusterLevels(
    swings.filter((s) => s.type === "low" && s.price <= last.close),
    tolerance,
    "support"
  );
  const resistanceLevels = clusterLevels(
    swings.filter((s) => s.type === "high" && s.price >= last.close),
    tolerance,
    "resistance"
  );

  // Breakout check against prior 20-bar range (strictly excluding current bar!)
  const priorWindow = candles.slice(-21, -1);
  const priorHigh = Math.max(...priorWindow.map((c) => c.high));
  const priorLow = Math.min(...priorWindow.map((c) => c.low));
  let breakout: MarketStructureAnalysis["breakout"] = {
    detected: false,
    direction: null,
    level: null,
    note: "Price remains within the prior 20-bar range.",
  };

  if (last.close > priorHigh) {
    breakout = {
      detected: true,
      direction: "bullish",
      level: priorHigh,
      note: `Closed above prior 20-bar high (${priorHigh.toFixed(spec.pricePrecision)}).`,
    };
  } else if (last.close < priorLow) {
    breakout = {
      detected: true,
      direction: "bearish",
      level: priorLow,
      note: `Closed below prior 20-bar low (${priorLow.toFixed(spec.pricePrecision)}).`,
    };
  }

  // Pullback check in trending market toward EMA 20
  let pullback: MarketStructureAnalysis["pullback"] = {
    detected: false,
    direction: null,
    note: "No active EMA 20 pullback detected.",
  };
  if (snapshot.ema20 !== null && currentAtr !== null) {
    const distance = Math.abs(last.close - snapshot.ema20);
    if (trend === "bullish" && distance <= currentAtr * 0.6 && last.low <= snapshot.ema20 * 1.001) {
      pullback = {
        detected: true,
        direction: "bullish",
        note: "Uptrend price testing near EMA 20 support zone.",
      };
    } else if (
      trend === "bearish" &&
      distance <= currentAtr * 0.6 &&
      last.high >= snapshot.ema20 * 0.999
    ) {
      pullback = {
        detected: true,
        direction: "bearish",
        note: "Downtrend price testing near EMA 20 resistance zone.",
      };
    }
  }

  return {
    trend,
    trendStrength,
    trendReasons,
    volatilityRegime,
    atrPips: currentAtr !== null ? currentAtr / spec.pipSize : null,
    atrPercentile,
    breakout,
    pullback,
    swings: swings.slice(-24),
    supportLevels,
    resistanceLevels,
  };
}
