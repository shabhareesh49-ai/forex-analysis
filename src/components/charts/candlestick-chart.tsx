"use client";

import * as React from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { formatInstrumentPrice } from "@/lib/constants/instruments";
import type { BacktestTrade } from "@/types/backtest";
import type { Candle, InstrumentSymbol } from "@/types/market";

export interface ChartOverlaysConfig {
  ema9?: boolean;
  ema20?: boolean;
  ema50?: boolean;
  ema200?: boolean;
  sma20?: boolean;
  bollinger?: boolean;
  vwap?: boolean;
  volume?: boolean;
}

export interface ChartIndicatorLines {
  times: number[];
  ema9?: Array<number | null>;
  ema20?: Array<number | null>;
  ema50?: Array<number | null>;
  ema200?: Array<number | null>;
  sma20?: Array<number | null>;
  bbUpper?: Array<number | null>;
  bbMiddle?: Array<number | null>;
  bbLower?: Array<number | null>;
  vwap?: Array<number | null>;
}

interface OhlcReadout {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

const EMPTY_LEVELS: number[] = [];

export function CandlestickChart({
  symbol,
  candles,
  overlays,
  indicators,
  trades,
  drawnLevels = EMPTY_LEVELS,
  onAddLevel,
  drawMode = false,
  height = 420,
}: {
  symbol: InstrumentSymbol;
  candles: Candle[];
  overlays?: ChartOverlaysConfig;
  indicators?: ChartIndicatorLines;
  trades?: BacktestTrade[];
  drawnLevels?: number[];
  onAddLevel?: (price: number) => void;
  drawMode?: boolean;
  height?: number;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const chartRef = React.useRef<IChartApi | null>(null);
  const candleSeriesRef = React.useRef<ISeriesApi<"Candlestick"> | null>(null);
  const markersRef = React.useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const priceLinesRef = React.useRef<IPriceLine[]>([]);
  const overlaySeriesRef = React.useRef<Array<ISeriesApi<"Line"> | ISeriesApi<"Histogram">>>([]);
  const isApplyingDataRef = React.useRef(false);
  const [readout, setReadout] = React.useState<OhlcReadout | null>(null);

  // Keep latest callbacks in refs for chart event listeners
  const drawModeRef = React.useRef(drawMode);
  const onAddLevelRef = React.useRef(onAddLevel);
  React.useEffect(() => {
    drawModeRef.current = drawMode;
    onAddLevelRef.current = onAddLevel;
  }, [drawMode, onAddLevel]);

  // Initialize chart once
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: "#0b0d11" },
        textColor: "#98a2b3",
        fontSize: 11,
        fontFamily: '"JetBrains Mono", "Cascadia Mono", Consolas, ui-monospace, monospace',
      },
      grid: {
        vertLines: { color: "#151921" },
        horzLines: { color: "#151921" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "#3b82f6", width: 1, style: 2, labelBackgroundColor: "#1a1e26" },
        horzLine: { color: "#3b82f6", width: 1, style: 2, labelBackgroundColor: "#1a1e26" },
      },
      rightPriceScale: {
        borderColor: "#1f242e",
        scaleMargins: { top: 0.08, bottom: 0.16 },
      },
      timeScale: {
        borderColor: "#1f242e",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const precision = symbol === "XAU/USD" ? 2 : symbol === "USD/JPY" ? 3 : 5;
    const minMove = precision === 2 ? 0.01 : precision === 3 ? 0.001 : 0.00001;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
      priceFormat: { type: "price", precision, minMove },
    });

    chart.subscribeCrosshairMove((param) => {
      // Ignore crosshair notifications emitted synchronously during programmatic setData/fitContent
      if (isApplyingDataRef.current) return;

      if (!param.time || !param.seriesData) {
        setReadout((prev) => (prev === null ? prev : null));
        return;
      }
      const data = param.seriesData.get(candleSeries) as
        | { open: number; high: number; low: number; close: number }
        | undefined;
      if (!data) return;
      const ts = typeof param.time === "number" ? param.time : null;
      const nextTime = ts
        ? new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC"
        : String(param.time);

      setReadout((prev) => {
        if (
          prev &&
          prev.time === nextTime &&
          prev.open === data.open &&
          prev.high === data.high &&
          prev.low === data.low &&
          prev.close === data.close
        ) {
          return prev;
        }
        return {
          time: nextTime,
          open: data.open,
          high: data.high,
          low: data.low,
          close: data.close,
          volume: null,
        };
      });
    });

    chart.subscribeClick((param) => {
      if (!drawModeRef.current || !onAddLevelRef.current || !param.point) return;
      const price = candleSeries.coordinateToPrice(param.point.y);
      if (price !== null && Number.isFinite(price) && price > 0) {
        onAddLevelRef.current(Number(price));
      }
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    markersRef.current = createSeriesMarkers(candleSeries, []);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      priceLinesRef.current = [];
      overlaySeriesRef.current = [];
      markersRef.current = null;
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
    };
  }, [height, symbol]);

  // Primitive overlay flags to avoid re-running effect on inline object literals
  const showEma9 = Boolean(overlays?.ema9);
  const showEma20 = Boolean(overlays?.ema20);
  const showEma50 = Boolean(overlays?.ema50);
  const showEma200 = Boolean(overlays?.ema200);
  const showSma20 = Boolean(overlays?.sma20);
  const showBollinger = Boolean(overlays?.bollinger);
  const showVwap = Boolean(overlays?.vwap);
  const showVolume = Boolean(overlays?.volume);

  // Update candle series data
  React.useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart || !candleSeries) return;

    isApplyingDataRef.current = true;
    try {
      const mappedCandles = candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }));
      candleSeries.setData(mappedCandles);
      if (candles.length > 0) {
        chart.timeScale().fitContent();
      }
    } finally {
      isApplyingDataRef.current = false;
    }
  }, [candles, symbol, height]);

  // Update indicator & volume overlay series
  React.useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    isApplyingDataRef.current = true;
    try {
      for (const s of overlaySeriesRef.current) {
        try {
          chart.removeSeries(s);
        } catch {
          // ignore if already removed
        }
      }
      overlaySeriesRef.current = [];

      if (showVolume && candles.some((c) => c.volume !== null && c.volume > 0)) {
        const volSeries = chart.addSeries(HistogramSeries, {
          priceFormat: { type: "volume" },
          priceScaleId: "",
        });
        volSeries.priceScale().applyOptions({
          scaleMargins: { top: 0.82, bottom: 0 },
        });
        volSeries.setData(
          candles
            .filter((c) => c.volume !== null)
            .map((c) => ({
              time: c.time as UTCTimestamp,
              value: c.volume ?? 0,
              color: c.close >= c.open ? "rgba(16,185,129,0.28)" : "rgba(239,68,68,0.28)",
            }))
        );
        overlaySeriesRef.current.push(volSeries);
      }

      const addLineOverlay = (
        values: Array<number | null> | undefined,
        color: string,
        lineWidth: 1 | 2 = 1,
        lineStyle: 0 | 2 = 0
      ) => {
        if (!values || !indicators?.times) return;
        const points = indicators.times
          .map((t, idx) => {
            const val = values[idx];
            if (val === null || val === undefined || !Number.isFinite(val)) return null;
            return { time: t as UTCTimestamp, value: val };
          })
          .filter((p): p is { time: UTCTimestamp; value: number } => p !== null);

        if (points.length === 0) return;
        const line = chart.addSeries(LineSeries, {
          color,
          lineWidth,
          lineStyle,
          crosshairMarkerVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        line.setData(points);
        overlaySeriesRef.current.push(line);
      };

      if (indicators) {
        if (showEma9) addLineOverlay(indicators.ema9, "#38bdf8", 1);
        if (showEma20) addLineOverlay(indicators.ema20, "#3b82f6", 1);
        if (showEma50) addLineOverlay(indicators.ema50, "#f59e0b", 1);
        if (showEma200) addLineOverlay(indicators.ema200, "#a855f7", 2);
        if (showSma20) addLineOverlay(indicators.sma20, "#94a3b8", 1, 2);
        if (showBollinger) {
          addLineOverlay(indicators.bbUpper, "#64748b", 1, 2);
          addLineOverlay(indicators.bbMiddle, "#475569", 1, 2);
          addLineOverlay(indicators.bbLower, "#64748b", 1, 2);
        }
        if (showVwap) addLineOverlay(indicators.vwap, "#10b981", 1, 2);
      }
    } finally {
      isApplyingDataRef.current = false;
    }
  }, [
    candles,
    indicators,
    symbol,
    height,
    showEma9,
    showEma20,
    showEma50,
    showEma200,
    showSma20,
    showBollinger,
    showVwap,
    showVolume,
  ]);

  // Update trade markers for backtesting chart
  React.useEffect(() => {
    if (!markersRef.current) return;
    isApplyingDataRef.current = true;
    try {
      if (trades && trades.length > 0) {
        const markers = trades
          .flatMap((t) => [
            {
              time: t.entryTimeUnix as UTCTimestamp,
              position: (t.direction === "long" ? "belowBar" : "aboveBar") as "belowBar" | "aboveBar",
              color: t.direction === "long" ? "#10b981" : "#ef4444",
              shape: (t.direction === "long" ? "arrowUp" : "arrowDown") as "arrowUp" | "arrowDown",
              text: `${t.direction === "long" ? "L" : "S"}`,
            },
            {
              time: t.exitTimeUnix as UTCTimestamp,
              position: (t.direction === "long" ? "aboveBar" : "belowBar") as "belowBar" | "aboveBar",
              color: t.pnl >= 0 ? "#10b981" : "#ef4444",
              shape: "circle" as const,
              text: t.pnl >= 0 ? "+" : "-",
            },
          ])
          .sort((a, b) => Number(a.time) - Number(b.time));
        markersRef.current.setMarkers(markers);
      } else {
        markersRef.current.setMarkers([]);
      }
    } finally {
      isApplyingDataRef.current = false;
    }
  }, [trades, symbol, height]);

  // Update drawn horizontal S/R price lines
  React.useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;
    for (const pl of priceLinesRef.current) {
      candleSeries.removePriceLine(pl);
    }
    priceLinesRef.current = drawnLevels.map((price) =>
      candleSeries.createPriceLine({
        price,
        color: "#60a5fa",
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: "Level",
      })
    );
  }, [drawnLevels, symbol, height]);

  const latest = candles.length > 0 ? candles[candles.length - 1] : null;
  const activeBar = readout ?? (latest ? {
    time: latest.openTimeIso.replace("T", " ").slice(0, 16) + " UTC",
    open: latest.open,
    high: latest.high,
    low: latest.low,
    close: latest.close,
    volume: latest.volume,
  } : null);

  return (
    <div className="relative w-full">
      {activeBar ? (
        <div className="pointer-events-none absolute left-3 top-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded bg-[#0b0d11]/85 px-2 py-1 text-[10px] font-mono tabular-nums border border-[#1f242e]">
          <span className="text-[#98a2b3]">{activeBar.time}</span>
          <span>
            <span className="text-[#667085] mr-1">O</span>
            {formatInstrumentPrice(activeBar.open, symbol)}
          </span>
          <span>
            <span className="text-[#667085] mr-1">H</span>
            {formatInstrumentPrice(activeBar.high, symbol)}
          </span>
          <span>
            <span className="text-[#667085] mr-1">L</span>
            {formatInstrumentPrice(activeBar.low, symbol)}
          </span>
          <span
            className={
              activeBar.close >= activeBar.open ? "text-[#10b981]" : "text-[#ef4444]"
            }
          >
            <span className="text-[#667085] mr-1">C</span>
            {formatInstrumentPrice(activeBar.close, symbol)}
          </span>
        </div>
      ) : null}
      {drawMode ? (
        <div className="pointer-events-none absolute right-3 top-2 z-10 rounded border border-[#3b82f6]/40 bg-[#3b82f6]/15 px-2 py-0.5 text-[10px] text-[#60a5fa]">
          Click chart to place horizontal S/R line
        </div>
      ) : null}
      <div
        ref={containerRef}
        className={drawMode ? "w-full cursor-crosshair" : "w-full"}
        style={{ height }}
      />
    </div>
  );
}
