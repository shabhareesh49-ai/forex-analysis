import type { Candle } from "@/types/market";

export interface IndicatorSeriesBundle {
  ema9: Array<number | null>;
  ema20: Array<number | null>;
  ema50: Array<number | null>;
  ema200: Array<number | null>;
  sma20: Array<number | null>;
  rsi14: Array<number | null>;
  macd: {
    line: Array<number | null>;
    signal: Array<number | null>;
    histogram: Array<number | null>;
  };
  bollinger: {
    upper: Array<number | null>;
    middle: Array<number | null>;
    lower: Array<number | null>;
    bandwidthPct: Array<number | null>;
  };
  atr14: Array<number | null>;
  adx14: {
    adx: Array<number | null>;
    plusDi: Array<number | null>;
    minusDi: Array<number | null>;
  };
  stochRsi: {
    k: Array<number | null>;
    d: Array<number | null>;
  };
  vwap: Array<number | null>;
  hasVwapVolume: boolean;
}

export interface LatestIndicatorSnapshot {
  candleCount: number;
  lastCandleTime: string | null;
  status: "ready" | "partial" | "insufficient";
  ema9: number | null;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  sma20: number | null;
  rsi14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  bbBandwidthPct: number | null;
  atr14: number | null;
  adx14: number | null;
  plusDi: number | null;
  minusDi: number | null;
  stochRsiK: number | null;
  stochRsiD: number | null;
  vwap: number | null;
  hasVwapVolume: boolean;
}

export function calculateSMA(values: Array<number | null>, period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;

  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    let valid = true;
    for (let j = i - period + 1; j <= i; j += 1) {
      const v = values[j];
      if (v === null || !Number.isFinite(v)) {
        valid = false;
        break;
      }
      sum += v;
    }
    if (valid) out[i] = sum / period;
  }
  return out;
}

/**
 * Exponential Moving Average seeded with SMA of first `period` valid consecutive values.
 * Strictly causal: out[i] depends only on values[0..i].
 */
export function calculateEMA(values: Array<number | null>, period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;

  const k = 2 / (period + 1);
  let seeded = false;
  let prevEma = 0;
  let runStart = -1;

  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      seeded = false;
      runStart = -1;
      continue;
    }

    if (!seeded) {
      if (runStart === -1) runStart = i;
      if (i - runStart + 1 === period) {
        let sum = 0;
        for (let j = runStart; j <= i; j += 1) {
          sum += values[j]!;
        }
        prevEma = sum / period;
        out[i] = prevEma;
        seeded = true;
      }
    } else {
      prevEma = (v - prevEma) * k + prevEma;
      out[i] = prevEma;
    }
  }

  return out;
}

/**
 * Wilder's RSI (default period 14). Strictly causal.
 */
export function calculateRSI(closes: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(closes.length).fill(null);
  if (period <= 0 || closes.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i += 1) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i += 1) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    if (avgLoss === 0) {
      out[i] = avgGain === 0 ? 50 : 100;
    } else {
      const rs = avgGain / avgLoss;
      out[i] = 100 - 100 / (1 + rs);
    }
  }

  return out;
}

export function calculateMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
) {
  const fast = calculateEMA(closes, fastPeriod);
  const slow = calculateEMA(closes, slowPeriod);
  const line: Array<number | null> = closes.map((_, i) =>
    fast[i] !== null && slow[i] !== null ? fast[i]! - slow[i]! : null
  );
  const signal = calculateEMA(line, signalPeriod);
  const histogram: Array<number | null> = line.map((l, i) =>
    l !== null && signal[i] !== null ? l - signal[i]! : null
  );
  return { line, signal, histogram };
}

export function calculateBollingerBands(
  closes: number[],
  period = 20,
  stdDevMult = 2
) {
  const middle = calculateSMA(closes, period);
  const upper: Array<number | null> = new Array(closes.length).fill(null);
  const lower: Array<number | null> = new Array(closes.length).fill(null);
  const bandwidthPct: Array<number | null> = new Array(closes.length).fill(null);

  for (let i = period - 1; i < closes.length; i += 1) {
    const m = middle[i];
    if (m === null) continue;
    let sumSq = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const d = closes[j] - m;
      sumSq += d * d;
    }
    const std = Math.sqrt(sumSq / period);
    const u = m + stdDevMult * std;
    const l = m - stdDevMult * std;
    upper[i] = u;
    lower[i] = l;
    bandwidthPct[i] = m !== 0 ? ((u - l) / m) * 100 : null;
  }

  return { upper, middle, lower, bandwidthPct };
}

/**
 * Wilder's Average True Range (ATR).
 */
export function calculateATR(candles: Candle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (period <= 0 || candles.length <= period) return out;

  const tr: number[] = new Array(candles.length).fill(0);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < candles.length; i += 1) {
    const prevClose = candles[i - 1].close;
    const hl = candles[i].high - candles[i].low;
    const hc = Math.abs(candles[i].high - prevClose);
    const lc = Math.abs(candles[i].low - prevClose);
    tr[i] = Math.max(hl, hc, lc);
  }

  let initialSum = 0;
  for (let i = 1; i <= period; i += 1) {
    initialSum += tr[i];
  }
  let atr = initialSum / period;
  out[period] = atr;

  for (let i = period + 1; i < candles.length; i += 1) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }

  return out;
}

/**
 * Wilder's ADX with +DI and -DI.
 */
export function calculateADX(candles: Candle[], period = 14) {
  const len = candles.length;
  const adx: Array<number | null> = new Array(len).fill(null);
  const plusDi: Array<number | null> = new Array(len).fill(null);
  const minusDi: Array<number | null> = new Array(len).fill(null);

  if (len <= period * 2) return { adx, plusDi, minusDi };

  const tr: number[] = new Array(len).fill(0);
  const plusDm: number[] = new Array(len).fill(0);
  const minusDm: number[] = new Array(len).fill(0);

  for (let i = 1; i < len; i += 1) {
    const upMove = candles[i].high - candles[i - 1].high;
    const downMove = candles[i - 1].low - candles[i].low;
    plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;

    const hl = candles[i].high - candles[i].low;
    const hc = Math.abs(candles[i].high - candles[i - 1].close);
    const lc = Math.abs(candles[i].low - candles[i - 1].close);
    tr[i] = Math.max(hl, hc, lc);
  }

  let smoothTr = 0;
  let smoothPlus = 0;
  let smoothMinus = 0;

  for (let i = 1; i <= period; i += 1) {
    smoothTr += tr[i];
    smoothPlus += plusDm[i];
    smoothMinus += minusDm[i];
  }

  const dxValues: Array<number | null> = new Array(len).fill(null);

  const computeDiDx = (idx: number) => {
    const pdi = smoothTr === 0 ? 0 : (100 * smoothPlus) / smoothTr;
    const mdi = smoothTr === 0 ? 0 : (100 * smoothMinus) / smoothTr;
    plusDi[idx] = pdi;
    minusDi[idx] = mdi;
    const sum = pdi + mdi;
    dxValues[idx] = sum === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / sum;
  };

  computeDiDx(period);

  for (let i = period + 1; i < len; i += 1) {
    smoothTr = smoothTr - smoothTr / period + tr[i];
    smoothPlus = smoothPlus - smoothPlus / period + plusDm[i];
    smoothMinus = smoothMinus - smoothMinus / period + minusDm[i];
    computeDiDx(i);
  }

  const firstAdxIdx = period * 2 - 1;
  let dxSum = 0;
  for (let i = period; i <= firstAdxIdx; i += 1) {
    dxSum += dxValues[i] ?? 0;
  }
  let prevAdx = dxSum / period;
  adx[firstAdxIdx] = prevAdx;

  for (let i = firstAdxIdx + 1; i < len; i += 1) {
    prevAdx = (prevAdx * (period - 1) + (dxValues[i] ?? 0)) / period;
    adx[i] = prevAdx;
  }

  return { adx, plusDi, minusDi };
}

export function calculateStochasticRSI(
  closes: number[],
  rsiPeriod = 14,
  stochPeriod = 14,
  kSmooth = 3,
  dSmooth = 3
) {
  const rsi = calculateRSI(closes, rsiPeriod);
  const rawStoch: Array<number | null> = new Array(closes.length).fill(null);

  for (let i = stochPeriod - 1; i < closes.length; i += 1) {
    let minRsi = Infinity;
    let maxRsi = -Infinity;
    let valid = true;
    for (let j = i - stochPeriod + 1; j <= i; j += 1) {
      const r = rsi[j];
      if (r === null) {
        valid = false;
        break;
      }
      if (r < minRsi) minRsi = r;
      if (r > maxRsi) maxRsi = r;
    }
    if (!valid) continue;
    const range = maxRsi - minRsi;
    rawStoch[i] = range === 0 ? 50 : ((rsi[i]! - minRsi) / range) * 100;
  }

  const k = calculateSMA(rawStoch, kSmooth);
  const d = calculateSMA(k, dSmooth);
  return { k, d };
}

/**
 * Session-anchored VWAP (resets each UTC calendar day).
 * Returns nulls and hasVwapVolume=false if volume data is absent or all zero.
 */
export function calculateVWAP(candles: Candle[]): {
  values: Array<number | null>;
  hasVwapVolume: boolean;
} {
  const hasVwapVolume = candles.some(
    (c) => c.volume !== null && Number.isFinite(c.volume) && c.volume > 0
  );
  if (!hasVwapVolume) {
    return { values: new Array(candles.length).fill(null), hasVwapVolume: false };
  }

  const values: Array<number | null> = new Array(candles.length).fill(null);
  let currentDay = "";
  let cumPv = 0;
  let cumVol = 0;

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const day = c.openTimeIso.slice(0, 10);
    if (day !== currentDay) {
      currentDay = day;
      cumPv = 0;
      cumVol = 0;
    }
    const vol = c.volume !== null && c.volume > 0 ? c.volume : 0;
    if (vol > 0) {
      const typical = (c.high + c.low + c.close) / 3;
      cumPv += typical * vol;
      cumVol += vol;
    }
    values[i] = cumVol > 0 ? cumPv / cumVol : null;
  }

  return { values, hasVwapVolume: true };
}

export function calculateAllIndicators(candles: Candle[]): IndicatorSeriesBundle {
  const closes = candles.map((c) => c.close);
  const vwapRes = calculateVWAP(candles);

  return {
    ema9: calculateEMA(closes, 9),
    ema20: calculateEMA(closes, 20),
    ema50: calculateEMA(closes, 50),
    ema200: calculateEMA(closes, 200),
    sma20: calculateSMA(closes, 20),
    rsi14: calculateRSI(closes, 14),
    macd: calculateMACD(closes, 12, 26, 9),
    bollinger: calculateBollingerBands(closes, 20, 2),
    atr14: calculateATR(candles, 14),
    adx14: calculateADX(candles, 14),
    stochRsi: calculateStochasticRSI(closes, 14, 14, 3, 3),
    vwap: vwapRes.values,
    hasVwapVolume: vwapRes.hasVwapVolume,
  };
}

export function getLatestIndicatorSnapshot(
  candles: Candle[],
  bundle: IndicatorSeriesBundle
): LatestIndicatorSnapshot {
  const i = candles.length - 1;
  if (i < 0) {
    return {
      candleCount: 0,
      lastCandleTime: null,
      status: "insufficient",
      ema9: null,
      ema20: null,
      ema50: null,
      ema200: null,
      sma20: null,
      rsi14: null,
      macdLine: null,
      macdSignal: null,
      macdHistogram: null,
      bbUpper: null,
      bbMiddle: null,
      bbLower: null,
      bbBandwidthPct: null,
      atr14: null,
      adx14: null,
      plusDi: null,
      minusDi: null,
      stochRsiK: null,
      stochRsiD: null,
      vwap: null,
      hasVwapVolume: false,
    };
  }

  const status: "ready" | "partial" | "insufficient" =
    candles.length >= 200 ? "ready" : candles.length >= 30 ? "partial" : "insufficient";

  return {
    candleCount: candles.length,
    lastCandleTime: candles[i].openTimeIso,
    status,
    ema9: bundle.ema9[i],
    ema20: bundle.ema20[i],
    ema50: bundle.ema50[i],
    ema200: bundle.ema200[i],
    sma20: bundle.sma20[i],
    rsi14: bundle.rsi14[i],
    macdLine: bundle.macd.line[i],
    macdSignal: bundle.macd.signal[i],
    macdHistogram: bundle.macd.histogram[i],
    bbUpper: bundle.bollinger.upper[i],
    bbMiddle: bundle.bollinger.middle[i],
    bbLower: bundle.bollinger.lower[i],
    bbBandwidthPct: bundle.bollinger.bandwidthPct[i],
    atr14: bundle.atr14[i],
    adx14: bundle.adx14.adx[i],
    plusDi: bundle.adx14.plusDi[i],
    minusDi: bundle.adx14.minusDi[i],
    stochRsiK: bundle.stochRsi.k[i],
    stochRsiD: bundle.stochRsi.d[i],
    vwap: bundle.vwap[i],
    hasVwapVolume: bundle.hasVwapVolume,
  };
}
