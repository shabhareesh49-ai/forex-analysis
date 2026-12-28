import { TIMEFRAME_SECONDS } from "@/lib/constants/instruments";
import type { Candle, Timeframe } from "@/types/market";

export interface RawCandleInput {
  datetime: string | number; // ISO string, "YYYY-MM-DD HH:mm:ss", "YYYY-MM-DD", or unix seconds/ms
  open: number | string;
  high: number | string;
  low: number | string;
  close: number | string;
  volume?: number | string | null;
  isClosed?: boolean;
}

/**
 * Parse a provider timestamp strictly as UTC unix seconds.
 * Strings without a timezone suffix (e.g., Twelve Data "2025-01-10 14:00:00"
 * or Alpha Vantage "2025-01-10") are interpreted explicitly as UTC.
 */
export function parseUtcUnixSeconds(input: string | number): number | null {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input <= 0) return null;
    // Detect milliseconds vs seconds
    return input > 1e12 ? Math.floor(input / 1000) : Math.floor(input);
  }

  const trimmed = input.trim();
  if (!trimmed) return null;

  // Date-only: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const ms = Date.parse(`${trimmed}T00:00:00Z`);
    return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
  }

  // Space-separated without timezone: YYYY-MM-DD HH:mm:ss
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const normalized = trimmed.replace(" ", "T") + "Z";
    const ms = Date.parse(normalized);
    return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
  }

  // ISO with timezone or RFC string
  const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(trimmed);
  const candidate = hasTz ? trimmed : `${trimmed}Z`;
  const ms = Date.parse(candidate);
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}

/**
 * Validate, normalize to UTC, deduplicate by open timestamp, and sort ascending.
 */
export function normalizeCandles(
  inputs: RawCandleInput[],
  timeframe: Timeframe,
  nowUnixSeconds = Math.floor(Date.now() / 1000)
): { candles: Candle[]; rejectedCount: number; duplicateCount: number; hasVolume: boolean } {
  const tfSeconds = TIMEFRAME_SECONDS[timeframe];
  const byTime = new Map<number, Candle>();
  let rejectedCount = 0;
  let duplicateCount = 0;
  let hasVolume = false;

  for (const raw of inputs) {
    const time = parseUtcUnixSeconds(raw.datetime);
    const open = Number(raw.open);
    const high = Number(raw.high);
    const low = Number(raw.low);
    const close = Number(raw.close);

    if (
      time === null ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      high <= 0 ||
      low <= 0 ||
      close <= 0 ||
      high < low ||
      high < open ||
      high < close ||
      low > open ||
      low > close
    ) {
      rejectedCount += 1;
      continue;
    }

    let volume: number | null = null;
    if (raw.volume !== null && raw.volume !== undefined && raw.volume !== "") {
      const v = Number(raw.volume);
      if (Number.isFinite(v) && v >= 0) {
        volume = v;
        if (v > 0) hasVolume = true;
      }
    }

    const isClosed =
      typeof raw.isClosed === "boolean"
        ? raw.isClosed
        : time + tfSeconds <= nowUnixSeconds;

    const candle: Candle = {
      time,
      openTimeIso: new Date(time * 1000).toISOString(),
      open,
      high,
      low,
      close,
      volume,
      isClosed,
    };

    if (byTime.has(time)) {
      duplicateCount += 1;
    }
    byTime.set(time, candle);
  }

  const candles = Array.from(byTime.values()).sort((a, b) => a.time - b.time);

  return { candles, rejectedCount, duplicateCount, hasVolume };
}

/**
 * Detect unexpected gaps between consecutive candles, ignoring normal Forex/Gold
 * weekend closures (Friday ~21:00 UTC to Sunday ~21:00 UTC).
 */
export function detectMissingCandleWarnings(
  candles: Candle[],
  timeframe: Timeframe
): string[] {
  if (candles.length < 2) return [];
  const tfSeconds = TIMEFRAME_SECONDS[timeframe];
  const warnings: string[] = [];
  const maxWarnings = 10;

  for (let i = 1; i < candles.length; i += 1) {
    const prev = candles[i - 1];
    const curr = candles[i];
    const delta = curr.time - prev.time;

    if (delta <= tfSeconds * 1.5) continue;

    // Skip normal FX weekend closure (Fri >= 18:00 UTC or Sat -> Sun >= 20:00 UTC or Mon <= 02:00 UTC, 24h..72h)
    const prevDate = new Date(prev.time * 1000);
    const currDate = new Date(curr.time * 1000);
    const prevDay = prevDate.getUTCDay(); // 5=Fri, 6=Sat, 0=Sun
    const currDay = currDate.getUTCDay();
    const isWeekendSpan =
      delta >= 24 * 3600 &&
      delta <= 72 * 3600 &&
      ((prevDay === 5 && prevDate.getUTCHours() >= 18) || prevDay === 6) &&
      ((currDay === 0 && currDate.getUTCHours() >= 20) ||
        (currDay === 1 && currDate.getUTCHours() <= 2));

    if (isWeekendSpan) continue;

    const expectedMissing = Math.max(1, Math.round(delta / tfSeconds) - 1);
    if (warnings.length < maxWarnings) {
      warnings.push(
        `Gap detected between ${prev.openTimeIso} and ${curr.openTimeIso} (~${expectedMissing} missing ${timeframe} bars)`
      );
    } else if (warnings.length === maxWarnings) {
      warnings.push("Additional gaps omitted from summary.");
      break;
    }
  }

  return warnings;
}

export function isDataStale(
  lastCandleTimeIso: string | null,
  timeframe: Timeframe,
  nowMs = Date.now()
): boolean {
  if (!lastCandleTimeIso) return true;
  const lastMs = Date.parse(lastCandleTimeIso);
  if (Number.isNaN(lastMs)) return true;

  // Allow up to 3x timeframe duration (+ 15 min buffer) before marking stale
  // Note: FX markets close over weekends, handled separately in alert UI notes.
  const maxAgeMs = (TIMEFRAME_SECONDS[timeframe] * 3 + 900) * 1000;
  return nowMs - lastMs > maxAgeMs;
}
