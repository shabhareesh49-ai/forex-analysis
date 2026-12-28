"use client";

import * as React from "react";
import Link from "next/link";
import {
  CandlestickChart as ChartIcon,
  Minus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  CandlestickChart,
  type ChartIndicatorLines,
  type ChartOverlaysConfig,
} from "@/components/charts/candlestick-chart";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Badge,
  Button,
  EmptyState,
  FreshnessBadge,
  Input,
  Panel,
  PanelHeader,
} from "@/components/ui/primitives";
import {
  PROVIDER_LABELS,
  TIMEFRAME_LABELS,
  formatInstrumentPrice,
} from "@/lib/constants/instruments";
import { formatNumber, formatUtcTimestamp } from "@/lib/utils";
import {
  SUPPORTED_TIMEFRAMES,
  type Candle,
  type DataFreshness,
  type MarketDataProviderId,
} from "@/types/market";

interface FullAnalysisData {
  provider: MarketDataProviderId;
  freshness: DataFreshness;
  fetchedAt: string;
  lastCandleTime: string | null;
  candleCount: number;
  hasVolume: boolean;
  missingCandleWarnings: string[];
  snapshot: {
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
  };
  structure: {
    trend: string;
    trendStrength: string;
    volatilityRegime: string;
    atrPips: number | null;
    breakout: { detected: boolean; note: string };
    pullback: { detected: boolean; note: string };
  };
  mtfTrends: Array<{
    timeframe: string;
    trend: string;
    trendStrength: string;
    candleCount: number;
    error?: string;
  }>;
  series: ChartIndicatorLines;
}

const OVERLAY_OPTIONS: Array<{ key: keyof ChartOverlaysConfig; label: string }> = [
  { key: "ema9", label: "EMA 9" },
  { key: "ema20", label: "EMA 20" },
  { key: "ema50", label: "EMA 50" },
  { key: "ema200", label: "EMA 200" },
  { key: "sma20", label: "SMA 20" },
  { key: "bollinger", label: "Bollinger" },
  { key: "vwap", label: "VWAP" },
  { key: "volume", label: "Volume" },
];

export default function ChartAnalysisPage() {
  const { symbol, timeframe, setTimeframe, status } = useTerminal();

  const [candles, setCandles] = React.useState<Candle[]>([]);
  const [analysis, setAnalysis] = React.useState<FullAnalysisData | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [drawMode, setDrawMode] = React.useState(false);
  const [drawnLevels, setDrawnLevels] = React.useState<number[]>([]);
  const [overlays, setOverlays] = React.useState<ChartOverlaysConfig>({
    ema20: true,
    ema50: true,
    ema200: false,
    bollinger: false,
    vwap: false,
    volume: true,
  });

  // Optional AI assistant state
  const [aiQuestion, setAiQuestion] = React.useState("");
  const [aiLoading, setAiLoading] = React.useState(false);
  const [aiReport, setAiReport] = React.useState<string | null>(null);
  const [aiError, setAiError] = React.useState<string | null>(null);

  const loadData = React.useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const refreshQs = forceRefresh ? "&refresh=true" : "";
        const [cRes, aRes] = await Promise.all([
          fetch(
            `/api/market-data/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}&limit=400${refreshQs}`,
            { cache: "no-store" }
          ),
          fetch(
            `/api/analysis?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}&mtf=true`,
            { cache: "no-store" }
          ),
        ]);
        if (!cRes.ok) {
          const e = (await cRes.json()) as { error?: string };
          setCandles([]);
          setAnalysis(null);
          setError(e.error || "Unable to load historical candles.");
          return;
        }
        const cData = (await cRes.json()) as { candles?: Candle[] };
        setCandles(cData.candles ?? []);
        if (aRes.ok) {
          const aData = (await aRes.json()) as FullAnalysisData;
          setAnalysis(aData);
        }
      } catch {
        setCandles([]);
        setAnalysis(null);
        setError("Network failure fetching market candles.");
      } finally {
        setLoading(false);
      }
    },
    [symbol, timeframe]
  );

  React.useEffect(() => {
    void loadData(false);
    setDrawnLevels([]);
  }, [loadData]);

  const toggleOverlay = (key: keyof ChartOverlaysConfig) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const runAiAssistant = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiReport(null);
    try {
      const res = await fetch("/api/analysis/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol,
          timeframe,
          mode: "market_summary",
          question: aiQuestion.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { report?: string; error?: string };
      if (!res.ok) {
        setAiError(json.error || "AI assistant unavailable.");
        return;
      }
      setAiReport(json.report ?? null);
    } catch {
      setAiError("Failed to contact AI analysis endpoint.");
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#0b0d11]">
          <div className="flex flex-wrap items-center gap-1.5">
            {SUPPORTED_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                  timeframe === tf
                    ? "bg-[#3b82f6] text-white"
                    : "bg-[#14171d] text-[#98a2b3] hover:text-[#e8ecf1]"
                }`}
              >
                {TIMEFRAME_LABELS[tf]}
              </button>
            ))}
            <span className="h-4 w-px bg-[#1f242e] mx-1" />
            {OVERLAY_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                onClick={() => toggleOverlay(opt.key)}
                className={`px-2 py-1 rounded text-[11px] cursor-pointer border transition-colors ${
                  overlays[opt.key]
                    ? "border-[#3b82f6]/50 bg-[#3b82f6]/15 text-[#60a5fa]"
                    : "border-[#1f242e] bg-[#0e1014] text-[#667085] hover:text-[#e8ecf1]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={drawMode ? "default" : "secondary"}
              onClick={() => setDrawMode((v) => !v)}
            >
              <Minus className="h-3 w-3" />
              {drawMode ? "Drawing S/R" : "Draw Level"}
            </Button>
            {drawnLevels.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDrawnLevels([])}
                title="Clear drawn levels"
              >
                <Trash2 className="h-3 w-3 text-[#ef4444]" />
                Clear ({drawnLevels.length})
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void loadData(true)}
              disabled={loading}
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              Sync
            </Button>
          </div>
        </div>
      </Panel>

      {/* Main Chart + Side Readout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <Panel className="xl:col-span-9">
          <PanelHeader
            title={`${symbol} • ${TIMEFRAME_LABELS[timeframe]}`}
            subtitle={
              analysis
                ? `${PROVIDER_LABELS[analysis.provider]} • ${analysis.candleCount} candles • Last: ${formatUtcTimestamp(analysis.lastCandleTime)}`
                : "Zoom, pan, crosshair OHLC readout, and horizontal level drawing"
            }
            right={
              <FreshnessBadge
                freshness={analysis?.freshness}
                unavailable={!analysis}
              />
            }
          />
          {candles.length > 0 ? (
            <CandlestickChart
              symbol={symbol}
              candles={candles}
              overlays={overlays}
              indicators={analysis?.series}
              drawnLevels={drawnLevels}
              drawMode={drawMode}
              onAddLevel={(price) => setDrawnLevels((prev) => [...prev, price])}
              height={490}
            />
          ) : (
            <EmptyState
              className="h-[490px] bg-[#0b0d11]"
              icon={<ChartIcon className="h-7 w-7" />}
              title={loading ? "Loading genuine OHLC candles..." : "Chart Data Unavailable"}
              description={
                error ??
                "Configure Twelve Data, OANDA v20, or Alpha Vantage in server environment variables to render genuine historical candlesticks."
              }
              action={
                <Button size="sm" variant="secondary" asChild>
                  <Link href="/settings">View Provider Setup</Link>
                </Button>
              }
            />
          )}
          {analysis && analysis.missingCandleWarnings.length > 0 ? (
            <div className="border-t border-[#1f242e] bg-[#f59e0b]/5 px-3.5 py-2 text-[10px] text-[#fbbf24]">
              Data gap warnings: {analysis.missingCandleWarnings.slice(0, 2).join(" • ")}
            </div>
          ) : null}
        </Panel>

        <div className="xl:col-span-3 space-y-3">
          {/* Technical Snapshot */}
          <Panel>
            <PanelHeader
              title="Indicators"
              subtitle={
                analysis
                  ? `Status: ${analysis.snapshot.status} (${analysis.candleCount} bars)`
                  : "No candle data"
              }
            />
            <div className="divide-y divide-[#1f242e] text-[11px]">
              {[
                ["EMA 9", analysis ? formatInstrumentPrice(analysis.snapshot.ema9, symbol) : "—"],
                ["EMA 20", analysis ? formatInstrumentPrice(analysis.snapshot.ema20, symbol) : "—"],
                ["EMA 50", analysis ? formatInstrumentPrice(analysis.snapshot.ema50, symbol) : "—"],
                ["EMA 200", analysis ? formatInstrumentPrice(analysis.snapshot.ema200, symbol) : "—"],
                ["SMA 20", analysis ? formatInstrumentPrice(analysis.snapshot.sma20, symbol) : "—"],
                ["RSI 14", analysis ? formatNumber(analysis.snapshot.rsi14, 2) : "—"],
                ["MACD", analysis ? formatNumber(analysis.snapshot.macdLine, 5) : "—"],
                ["Signal", analysis ? formatNumber(analysis.snapshot.macdSignal, 5) : "—"],
                ["Histogram", analysis ? formatNumber(analysis.snapshot.macdHistogram, 5) : "—"],
                ["BB Width %", analysis ? formatNumber(analysis.snapshot.bbBandwidthPct, 3) : "—"],
                ["ATR 14", analysis ? formatInstrumentPrice(analysis.snapshot.atr14, symbol) : "—"],
                ["ADX 14", analysis ? formatNumber(analysis.snapshot.adx14, 2) : "—"],
                ["+DI / -DI", analysis ? `${formatNumber(analysis.snapshot.plusDi, 1)} / ${formatNumber(analysis.snapshot.minusDi, 1)}` : "—"],
                ["Stoch RSI K/D", analysis ? `${formatNumber(analysis.snapshot.stochRsiK, 1)} / ${formatNumber(analysis.snapshot.stochRsiD, 1)}` : "—"],
                [
                  "VWAP",
                  analysis
                    ? analysis.snapshot.hasVwapVolume
                      ? formatInstrumentPrice(analysis.snapshot.vwap, symbol)
                      : "N/A (no volume)"
                    : "—",
                ],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between px-3 py-1.5">
                  <span className="text-[#98a2b3]">{k}</span>
                  <span className="font-mono text-[#e8ecf1] tabular-nums">{v}</span>
                </div>
              ))}
            </div>
          </Panel>

          {/* Multi-Timeframe Comparison */}
          <Panel>
            <PanelHeader title="Multi-Timeframe Trend" subtitle="Deterministic alignment" />
            <div className="divide-y divide-[#1f242e] text-[11px]">
              {(analysis?.mtfTrends ?? []).length === 0 ? (
                <div className="px-3 py-3 text-[#667085]">
                  Available once candles load from a configured provider.
                </div>
              ) : (
                analysis!.mtfTrends.map((m) => (
                  <div key={m.timeframe} className="flex items-center justify-between px-3 py-2">
                    <span className="font-mono text-[#e8ecf1]">
                      {m.timeframe.toUpperCase()}
                    </span>
                    <Badge
                      variant={
                        m.trend === "bullish"
                          ? "bull"
                          : m.trend === "bearish"
                            ? "bear"
                            : m.trend === "unavailable"
                              ? "warn"
                              : "neutral"
                      }
                    >
                      {m.trend}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      </div>

      {/* Optional AI Research Assistant */}
      <Panel>
        <PanelHeader
          title="Optional AI Market Summary"
          subtitle="Strictly grounded in verified numerical candles & indicators — separate from strategy engine"
          right={
            <Badge variant={status?.aiConfigured ? "accent" : "neutral"}>
              {status?.aiConfigured ? `${status.aiProvider} ready` : "AI not configured"}
            </Badge>
          }
        />
        <div className="p-3.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="Optional focus (e.g., explain conflicting signals between trend and RSI)..."
            />
            <Button
              variant="secondary"
              onClick={() => void runAiAssistant()}
              disabled={aiLoading || !status?.aiConfigured || !analysis}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiLoading ? "Analyzing..." : "Explain Current Data"}
            </Button>
          </div>
          {aiError ? (
            <p className="text-[11px] text-[#fbbf24]">{aiError}</p>
          ) : null}
          {aiReport ? (
            <div className="rounded border border-[#1f242e] bg-[#0b0d11] p-3 text-xs text-[#e8ecf1] whitespace-pre-wrap leading-relaxed">
              {aiReport}
            </div>
          ) : (
            <p className="text-[11px] text-[#667085]">
              AI output only interprets calculated metrics passed from the backend. It never invents prices or predicts future market moves.
            </p>
          )}
        </div>
      </Panel>
    </div>
  );
}
