import { describe, expect, it } from "vitest";
import {
  calculateADX,
  calculateAllIndicators,
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  calculateStochasticRSI,
  calculateVWAP,
} from "@/lib/indicators";
import type { Candle } from "@/types/market";

function makeFixtureCandles(closes: number[], withVolume = false): Candle[] {
  const startUnix = Date.parse("2026-01-05T00:00:00Z") / 1000;
  return closes.map((close, idx) => {
    const time = startUnix + idx * 3600;
    const open = idx === 0 ? close : closes[idx - 1];
    const high = Math.max(open, close) + 0.001;
    const low = Math.min(open, close) - 0.001;
    return {
      time,
      openTimeIso: new Date(time * 1000).toISOString(),
      open,
      high,
      low,
      close,
      volume: withVolume ? 100 + idx : null,
      isClosed: true,
    };
  });
}

describe("Technical indicator calculations", () => {
  it("computes SMA accurately and returns nulls before warmup", () => {
    const sma = calculateSMA([1, 2, 3, 4, 5], 3);
    expect(sma[0]).toBeNull();
    expect(sma[1]).toBeNull();
    expect(sma[2]).toBeCloseTo(2, 6);
    expect(sma[3]).toBeCloseTo(3, 6);
    expect(sma[4]).toBeCloseTo(4, 6);
  });

  it("computes EMA seeded by SMA and is strictly causal", () => {
    const values = [10, 11, 12, 13, 14, 15, 16];
    const full = calculateEMA(values, 3);
    expect(full[0]).toBeNull();
    expect(full[1]).toBeNull();
    expect(full[2]).toBeCloseTo(11, 6); // SMA(10,11,12)
    expect(full[3]).toBeCloseTo((13 - 11) * 0.5 + 11, 6);

    // Changing future values must NEVER change earlier EMA values (non-repainting)
    const mutated = [...values];
    mutated[6] = 9999;
    const fullMutated = calculateEMA(mutated, 3);
    for (let i = 0; i < 6; i += 1) {
      expect(fullMutated[i]).toEqual(full[i]);
    }
  });

  it("computes RSI within [0, 100] and handles monotonic uptrend", () => {
    const rising = Array.from({ length: 30 }, (_, i) => 1.1 + i * 0.001);
    const rsi = calculateRSI(rising, 14);
    expect(rsi[13]).toBeNull();
    expect(rsi[14]).toBeCloseTo(100, 4);
    expect(rsi[29]).toBeCloseTo(100, 4);
  });

  it("computes Bollinger Bands with upper >= middle >= lower", () => {
    const closes = Array.from({ length: 30 }, (_, i) => 1.08 + Math.sin(i / 2) * 0.005);
    const bb = calculateBollingerBands(closes, 20, 2);
    expect(bb.middle[18]).toBeNull();
    expect(bb.upper[25]!).toBeGreaterThan(bb.middle[25]!);
    expect(bb.middle[25]!).toBeGreaterThan(bb.lower[25]!);
  });

  it("computes MACD, ATR, ADX, and Stochastic RSI without NaN", () => {
    const closes = Array.from(
      { length: 80 },
      (_, i) => 1.08 + i * 0.0003 + Math.sin(i / 3) * 0.002
    );
    const candles = makeFixtureCandles(closes, false);
    const macd = calculateMACD(closes);
    const atr = calculateATR(candles, 14);
    const adx = calculateADX(candles, 14);
    const stoch = calculateStochasticRSI(closes);

    expect(macd.histogram[60]).not.toBeNull();
    expect(Number.isFinite(atr[60]!)).toBe(true);
    expect(atr[60]!).toBeGreaterThan(0);
    expect(Number.isFinite(adx.adx[60]!)).toBe(true);
    expect(stoch.k[60]!).toBeGreaterThanOrEqual(0);
    expect(stoch.k[60]!).toBeLessThanOrEqual(100);
  });

  it("returns null VWAP when volume is missing and computes VWAP when volume exists", () => {
    const closes = Array.from({ length: 30 }, (_, i) => 2600 + i * 1.5);
    const noVol = calculateVWAP(makeFixtureCandles(closes, false));
    expect(noVol.hasVwapVolume).toBe(false);
    expect(noVol.values.every((v) => v === null)).toBe(true);

    const withVol = calculateVWAP(makeFixtureCandles(closes, true));
    expect(withVol.hasVwapVolume).toBe(true);
    expect(withVol.values[29]).not.toBeNull();
    expect(Number.isFinite(withVol.values[29]!)).toBe(true);
  });

  it("bundles all indicators cleanly with zero lookahead", () => {
    const closes = Array.from({ length: 220 }, (_, i) => 1.08 + Math.sin(i / 8) * 0.01);
    const candles = makeFixtureCandles(closes, true);
    const bundle = calculateAllIndicators(candles);
    const last = candles.length - 1;
    expect(bundle.ema200[last]).not.toBeNull();

    // Mutate only the final candle and confirm prior bar indicators are unchanged
    const altered = [...candles];
    altered[last] = { ...altered[last], close: 1.5, high: 1.6 };
    const bundleAltered = calculateAllIndicators(altered);
    expect(bundleAltered.ema20[last - 1]).toEqual(bundle.ema20[last - 1]);
    expect(bundleAltered.rsi14[last - 1]).toEqual(bundle.rsi14[last - 1]);
    expect(bundleAltered.atr14[last - 1]).toEqual(bundle.atr14[last - 1]);
  });
});
