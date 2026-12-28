import { describe, expect, it } from "vitest";
import {
  detectMissingCandleWarnings,
  isDataStale,
  normalizeCandles,
  parseUtcUnixSeconds,
} from "@/lib/market-data/normalize";

describe("Market data normalization & UTC handling", () => {
  it("parses timezone-less timestamps strictly as UTC", () => {
    const a = parseUtcUnixSeconds("2026-03-10 14:00:00");
    const b = parseUtcUnixSeconds("2026-03-10T14:00:00Z");
    expect(a).toEqual(b);

    const dateOnly = parseUtcUnixSeconds("2026-03-10");
    expect(dateOnly).toEqual(Date.parse("2026-03-10T00:00:00Z") / 1000);
  });

  it("deduplicates candles, sorts ascending, and rejects invalid OHLC bars", () => {
    const res = normalizeCandles(
      [
        {
          datetime: "2026-03-10 15:00:00",
          open: "1.1000",
          high: "1.1050",
          low: "1.0990",
          close: "1.1030",
        },
        {
          // Duplicate timestamp — should deduplicate
          datetime: "2026-03-10T15:00:00Z",
          open: "1.1000",
          high: "1.1060",
          low: "1.0990",
          close: "1.1040",
        },
        {
          // Invalid bar: high < open
          datetime: "2026-03-10 16:00:00",
          open: "1.1050",
          high: "1.1010",
          low: "1.0990",
          close: "1.1000",
        },
        {
          datetime: "2026-03-10 14:00:00",
          open: "1.0980",
          high: "1.1010",
          low: "1.0970",
          close: "1.1000",
        },
      ],
      "1h"
    );

    expect(res.candles.length).toBe(2);
    expect(res.duplicateCount).toBe(1);
    expect(res.rejectedCount).toBe(1);
    expect(res.candles[0].openTimeIso).toBe("2026-03-10T14:00:00.000Z");
    expect(res.candles[1].openTimeIso).toBe("2026-03-10T15:00:00.000Z");
  });

  it("ignores normal FX weekend gaps and flags mid-week missing bars", () => {
    const res = normalizeCandles(
      [
        // Friday 20:00 UTC -> Sunday 22:00 UTC (normal FX weekend)
        {
          datetime: "2026-03-06T20:00:00Z",
          open: 1.1,
          high: 1.11,
          low: 1.09,
          close: 1.105,
        },
        {
          datetime: "2026-03-08T22:00:00Z",
          open: 1.105,
          high: 1.11,
          low: 1.1,
          close: 1.108,
        },
        // Monday 06:00 UTC (unexpected mid-week gap)
        {
          datetime: "2026-03-09T06:00:00Z",
          open: 1.108,
          high: 1.112,
          low: 1.106,
          close: 1.11,
        },
      ],
      "1h"
    );

    const warnings = detectMissingCandleWarnings(res.candles, "1h");
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain("2026-03-08T22:00:00.000Z");
  });

  it("correctly flags stale candles", () => {
    const now = Date.parse("2026-03-10T12:00:00Z");
    expect(isDataStale("2026-03-10T11:00:00Z", "1h", now)).toBe(false);
    expect(isDataStale("2026-03-09T00:00:00Z", "1h", now)).toBe(true);
    expect(isDataStale(null, "1h", now)).toBe(true);
  });
});
