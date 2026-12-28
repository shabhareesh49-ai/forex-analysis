"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CandlestickChart,
  Database,
  RefreshCw,
} from "lucide-react";
import {
  CandlestickChart as TvChart,
  type ChartIndicatorLines,
} from "@/components/charts/candlestick-chart";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Badge,
  Button,
  EmptyState,
  FreshnessBadge,
  Panel,
  PanelHeader,
  StatCell,
} from "@/components/ui/primitives";
import {
  INSTRUMENT_SPECS,
  PROVIDER_LABELS,
  TIMEFRAME_LABELS,
  formatInstrumentPrice,
} from "@/lib/constants/instruments";
import { formatCurrency, formatNumber, formatPercent, formatUtcTimestamp } from "@/lib/utils";
import type { AnalysisRecord } from "@/types/domain";
import type { Candle, DataFreshness, MarketDataProviderId } from "@/types/market";

interface AnalysisResponse {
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
    atr14: number | null;
    adx14: number | null;
    stochRsiK: number | null;
    vwap: number | null;
    hasVwapVolume: boolean;
  };
  structure: {
    trend: "bullish" | "bearish" | "sideways" | "insufficient";
    trendStrength: "strong" | "moderate" | "weak" | "unknown";
    trendReasons: string[];
    volatilityRegime: "high" | "normal" | "low" | "unknown";
    atrPips: number | null;
    atrPercentile: number | null;
    breakout: { detected: boolean; direction: string | null; note: string };
    pullback: { detected: boolean; direction: string | null; note: string };
    supportLevels: Array<{ price: number; touches: number }>;
    resistanceLevels: Array<{ price: number; touches: number }>;
  };
  series: ChartIndicatorLines;
}

interface RecentBacktestSummary {
  id: string;
  strategyName: string;
  strategyVersionNumber: number;
  symbol: string;
  timeframe: string;
  metrics: {
    totalTrades?: number;
    winRate?: number;
    netPnl?: number;
    profitFactor?: number | null;
    maxDrawdownPct?: number;
  };
  createdAt: string;
}

export default function DashboardPage() {
  const { symbol, setSymbol, timeframe, status, watchlist, userId } = useTerminal();

  const [candles, setCandles] = React.useState<Candle[]>([]);
  const [analysis, setAnalysis] = React.useState<AnalysisResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [feedError, setFeedError] = React.useState<string | null>(null);
  const [recentBacktests, setRecentBacktests] = React.useState<RecentBacktestSummary[]>([]);
  const [recentAnalyses, setRecentAnalyses] = React.useState<AnalysisRecord[]>([]);

  const loadMarket = React.useCallback(async () => {
    setLoading(true);
    setFeedError(null);
    try {
      const [cRes, aRes] = await Promise.all([
        fetch(
          `/api/market-data/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}&limit=250`,
          { cache: "no-store" }
        ),
        fetch(
          `/api/analysis?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`,
          { cache: "no-store" }
        ),
      ]);

      if (!cRes.ok) {
        const err = (await cRes.json()) as { error?: string };
        setCandles([]);
        setAnalysis(null);
        setFeedError(err.error || "Market data unavailable.");
        return;
      }

      const cJson = (await cRes.json()) as { candles?: Candle[] };
      setCandles(cJson.candles ?? []);

      if (aRes.ok) {
        const aJson = (await aRes.json()) as AnalysisResponse;
        setAnalysis(aJson);
      } else {
        setAnalysis(null);
      }
    } catch {
      setCandles([]);
      setAnalysis(null);
      setFeedError("Unable to reach market data API.");
    } finally {
      setLoading(false);
    }
  }, [symbol, timeframe]);

  React.useEffect(() => {
    void loadMarket();
  }, [loadMarket]);

  React.useEffect(() => {
    if (!userId) {
      setRecentBacktests([]);
      setRecentAnalyses([]);
      return;
    }
    fetch("/api/backtests", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { runs?: RecentBacktestSummary[] } | null) => {
        setRecentBacktests((d?.runs ?? []).slice(0, 5));
      })
      .catch(() => {});
    fetch("/api/analysis/history", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { records?: AnalysisRecord[] } | null) => {
        setRecentAnalyses((d?.records ?? []).slice(0, 5));
      })
      .catch(() => {});
  }, [userId]);

  const lastCandle = candles.length > 0 ? candles[candles.length - 1] : null;
  const prevCandle = candles.length > 1 ? candles[candles.length - 2] : null;
  const barChangePct =
    lastCandle && prevCandle && prevCandle.close > 0
      ? ((lastCandle.close - prevCandle.close) / prevCandle.close) * 100
      : null;

  const trendTone =
    analysis?.structure.trend === "bullish"
      ? "bull"
      : analysis?.structure.trend === "bearish"
        ? "bear"
        : "neutral";

  return (
    <div className="space-y-3">
      {/* Data Connection Banner when unconfigured */}
      {status && (!status.marketDataConfigured || !status.supabaseConfigured) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#f59e0b]/30 bg-[#f59e0b]/5 px-3.5 py-2 text-[11px] text-[#fbbf24]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              {!status.marketDataConfigured && !status.supabaseConfigured
                ? "Market data provider and Supabase credentials are not configured yet. No simulated prices or candles are displayed."
                : !status.marketDataConfigured
                  ? "Market data provider is not configured. Configure server API keys to load real OHLC candles."
                  : "Supabase is not configured. Persistence and authentication require NEXT_PUBLIC_SUPABASE_URL and keys."}
            </span>
          </div>
          <Link
            href="/settings"
            className="inline-flex items-center gap-1 underline hover:text-white"
          >
            Setup status <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      ) : null}

      {/* Market Overview Strip */}
      <Panel>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#1f242e]">
          <StatCell
            label="Instrument"
            value={symbol}
            subvalue={INSTRUMENT_SPECS[symbol].description}
          />
          <StatCell
            label="Last Candle Close"
            value={lastCandle ? formatInstrumentPrice(lastCandle.close, symbol) : "—"}
            subvalue={
              barChangePct !== null
                ? `${formatPercent(barChangePct, 3, true)} vs prior bar`
                : "No live/cached candle"
            }
            tone={
              barChangePct === null ? "neutral" : barChangePct >= 0 ? "bull" : "bear"
            }
          />
          <StatCell
            label="Trend Classification"
            value={
              analysis ? analysis.structure.trend.toUpperCase() : "UNAVAILABLE"
            }
            subvalue={
              analysis ? `Strength: ${analysis.structure.trendStrength}` : "Requires real candles"
            }
            tone={trendTone}
          />
          <StatCell
            label="Volatility (ATR 14)"
            value={
              analysis?.structure.atrPips !== null && analysis?.structure.atrPips !== undefined
                ? `${formatNumber(analysis.structure.atrPips, 1)} pips`
                : "—"
            }
            subvalue={
              analysis?.structure.volatilityRegime
                ? `Regime: ${analysis.structure.volatilityRegime}`
                : "—"
            }
          />
          <StatCell
            label="RSI 14 / ADX 14"
            value={
              analysis
                ? `${formatNumber(analysis.snapshot.rsi14, 1)} / ${formatNumber(analysis.snapshot.adx14, 1)}`
                : "— / —"
            }
            subvalue={analysis ? `${analysis.candleCount} candles used` : "0 candles"}
          />
          <StatCell
            label="Provider & Freshness"
            value={
              analysis
                ? PROVIDER_LABELS[analysis.provider] ?? analysis.provider
                : status?.activeProvider
                  ? PROVIDER_LABELS[status.activeProvider] ?? status.activeProvider
                  : "None"
            }
            subvalue={
              analysis
                ? `${analysis.freshness.toUpperCase()} • ${TIMEFRAME_LABELS[timeframe]}`
                : "Awaiting connection"
            }
            tone={analysis ? "accent" : "warn"}
          />
        </div>
      </Panel>

      {/* Main Grid: Chart + Watchlist */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* Main Market Chart */}
        <Panel className="xl:col-span-9">
          <PanelHeader
            title={`${symbol} • ${TIMEFRAME_LABELS[timeframe]} Market Chart`}
            subtitle={
              analysis
                ? `Last candle: ${formatUtcTimestamp(analysis.lastCandleTime)} • ${analysis.candleCount} genuine candles`
                : "Candles load exclusively from configured market data providers"
            }
            right={
              <>
                <FreshnessBadge
                  freshness={analysis?.freshness}
                  unavailable={!analysis}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void loadMarket()}
                  disabled={loading}
                >
                  <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link href="/chart-analysis">Full Chart</Link>
                </Button>
              </>
            }
          />
          {candles.length > 0 ? (
            <TvChart
              symbol={symbol}
              candles={candles}
              indicators={analysis?.series}
              overlays={{ ema20: true, ema50: true, volume: Boolean(analysis?.hasVolume) }}
              height={360}
            />
          ) : (
            <EmptyState
              className="h-[360px] bg-[#0b0d11]"
              icon={<CandlestickChart className="h-7 w-7" />}
              title={loading ? "Loading market candles..." : "No Market Candles Available"}
              description={
                feedError ??
                "Configure a genuine market data provider (Twelve Data, OANDA v20, or Alpha Vantage) in server environment variables. This workspace never renders fabricated candles."
              }
              action={
                <Button size="sm" variant="secondary" asChild>
                  <Link href="/settings">Open Data Provider Settings</Link>
                </Button>
              }
            />
          )}
        </Panel>

        {/* Watchlist Panel */}
        <Panel className="xl:col-span-3 flex flex-col">
          <PanelHeader
            title="Watchlist"
            subtitle={`${watchlist.length} instruments`}
            right={
              <Link
                href="/market-watch"
                className="text-[11px] text-[#60a5fa] hover:underline"
              >
                Manage
              </Link>
            }
          />
          <div className="divide-y divide-[#1f242e] flex-1 overflow-y-auto max-h-[360px]">
            {watchlist.length === 0 ? (
              <EmptyState
                title="Watchlist is empty"
                description="Add Forex pairs or XAU/USD from Market Watch."
              />
            ) : (
              watchlist.map((item) => {
                const active = item === symbol;
                const spec = INSTRUMENT_SPECS[item];
                return (
                  <button
                    key={item}
                    onClick={() => setSymbol(item)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      active ? "bg-[#14171d]" : "hover:bg-[#11141a]"
                    }`}
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-[#e8ecf1] flex items-center gap-1.5">
                        <span>{item}</span>
                        {active ? (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#3b82f6]" />
                        ) : null}
                      </div>
                      <div className="text-[10px] text-[#667085]">{spec.description}</div>
                    </div>
                    <Badge variant={spec.assetClass === "metal" ? "warn" : "neutral"}>
                      {spec.assetClass === "metal" ? "Metal" : "FX"}
                    </Badge>
                  </button>
                );
              })
            )}
          </div>
        </Panel>
      </div>

      {/* Middle Analytics Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {/* Trend & Volatility */}
        <Panel>
          <PanelHeader
            title="Trend & Volatility Structure"
            subtitle={analysis ? `Status: ${analysis.snapshot.status}` : "Awaiting candles"}
          />
          <div className="p-3.5 space-y-3 text-xs">
            {!analysis ? (
              <p className="text-[11px] text-[#667085]">
                Deterministic trend, breakout, pullback, and ATR volatility regime require genuine historical candles.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[#98a2b3]">Detected Trend</span>
                  <Badge variant={trendTone}>
                    {analysis.structure.trend} ({analysis.structure.trendStrength})
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#98a2b3]">Volatility Regime</span>
                  <Badge
                    variant={
                      analysis.structure.volatilityRegime === "high"
                        ? "warn"
                        : analysis.structure.volatilityRegime === "low"
                          ? "accent"
                          : "neutral"
                    }
                  >
                    {analysis.structure.volatilityRegime}
                    {analysis.structure.atrPercentile !== null
                      ? ` (P${analysis.structure.atrPercentile})`
                      : ""}
                  </Badge>
                </div>
                <div className="border-t border-[#1f242e] pt-2 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-[#667085]">
                    Breakout / Pullback
                  </div>
                  <p className="text-[11px] text-[#98a2b3]">{analysis.structure.breakout.note}</p>
                  <p className="text-[11px] text-[#98a2b3]">{analysis.structure.pullback.note}</p>
                </div>
                {analysis.structure.trendReasons.length > 0 ? (
                  <div className="border-t border-[#1f242e] pt-2 space-y-1">
                    {analysis.structure.trendReasons.map((r) => (
                      <div key={r} className="text-[11px] text-[#667085]">
                        • {r}
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </div>
        </Panel>

        {/* Support & Resistance */}
        <Panel>
          <PanelHeader
            title="Support & Resistance"
            subtitle="Causal swing clusters"
          />
          <div className="p-3.5 space-y-3 text-xs">
            {!analysis ? (
              <p className="text-[11px] text-[#667085]">
                Estimated support and resistance levels populate automatically from confirmed swing highs and lows once candle data loads.
              </p>
            ) : (
              <>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#ef4444] mb-1.5">
                    Resistance Zones
                  </div>
                  {analysis.structure.resistanceLevels.length === 0 ? (
                    <div className="text-[11px] text-[#667085]">None above current close</div>
                  ) : (
                    <div className="space-y-1">
                      {analysis.structure.resistanceLevels.map((lvl, idx) => (
                        <div
                          key={`r-${idx}`}
                          className="flex items-center justify-between font-mono text-[11px] tabular-nums"
                        >
                          <span className="text-[#ef4444]">
                            {formatInstrumentPrice(lvl.price, symbol)}
                          </span>
                          <span className="text-[#667085]">{lvl.touches} touch(es)</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="border-t border-[#1f242e] pt-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[#10b981] mb-1.5">
                    Support Zones
                  </div>
                  {analysis.structure.supportLevels.length === 0 ? (
                    <div className="text-[11px] text-[#667085]">None below current close</div>
                  ) : (
                    <div className="space-y-1">
                      {analysis.structure.supportLevels.map((lvl, idx) => (
                        <div
                          key={`s-${idx}`}
                          className="flex items-center justify-between font-mono text-[11px] tabular-nums"
                        >
                          <span className="text-[#10b981]">
                            {formatInstrumentPrice(lvl.price, symbol)}
                          </span>
                          <span className="text-[#667085]">{lvl.touches} touch(es)</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </Panel>

        {/* Technical Indicator Summary */}
        <Panel>
          <PanelHeader
            title="Indicator Summary"
            subtitle={
              analysis
                ? `Computed from ${analysis.candleCount} bars`
                : "Deterministic calculations"
            }
          />
          <div className="divide-y divide-[#1f242e] text-[11px]">
            {[
              { label: "EMA 9 / EMA 20", val: analysis ? `${formatInstrumentPrice(analysis.snapshot.ema9, symbol)} / ${formatInstrumentPrice(analysis.snapshot.ema20, symbol)}` : "—" },
              { label: "EMA 50 / EMA 200", val: analysis ? `${formatInstrumentPrice(analysis.snapshot.ema50, symbol)} / ${formatInstrumentPrice(analysis.snapshot.ema200, symbol)}` : "—" },
              { label: "SMA 20", val: analysis ? formatInstrumentPrice(analysis.snapshot.sma20, symbol) : "—" },
              { label: "RSI 14", val: analysis ? formatNumber(analysis.snapshot.rsi14, 2) : "—" },
              { label: "MACD Hist", val: analysis ? formatNumber(analysis.snapshot.macdHistogram, 5) : "—" },
              { label: "Stoch RSI %K", val: analysis ? formatNumber(analysis.snapshot.stochRsiK, 2) : "—" },
              { label: "ATR 14", val: analysis ? formatInstrumentPrice(analysis.snapshot.atr14, symbol) : "—" },
              {
                label: "VWAP (UTC day)",
                val: analysis
                  ? analysis.snapshot.hasVwapVolume
                    ? formatInstrumentPrice(analysis.snapshot.vwap, symbol)
                    : "No volume feed"
                  : "—",
              },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between px-3.5 py-2"
              >
                <span className="text-[#98a2b3]">{row.label}</span>
                <span className="font-mono text-[#e8ecf1] tabular-nums">{row.val}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Bottom Row: Strategy Backtests & Recent Analysis History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Panel>
          <PanelHeader
            title="Strategy Performance"
            subtitle="Recent saved historical backtests"
            right={
              <Link
                href="/backtesting"
                className="text-[11px] text-[#60a5fa] hover:underline"
              >
                Open Backtesting
              </Link>
            }
          />
          {recentBacktests.length === 0 ? (
            <EmptyState
              icon={<Activity className="h-5 w-5" />}
              title={userId ? "No saved backtests yet" : "Sign in to load saved backtests"}
              description="Run a genuine historical backtest in the Backtesting module. Unverified strategies are never shown with fabricated metrics."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px]">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">Strategy</th>
                    <th className="text-left px-3 py-2 font-medium">Pair</th>
                    <th className="text-right px-3 py-2 font-medium">Trades</th>
                    <th className="text-right px-3 py-2 font-medium">Win %</th>
                    <th className="text-right px-3 py-2 font-medium">Net P&amp;L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f242e] font-mono tabular-nums">
                  {recentBacktests.map((bt) => (
                    <tr key={bt.id} className="hover:bg-[#14171d]">
                      <td className="px-3 py-2 font-sans text-[#e8ecf1]">
                        {bt.strategyName}{" "}
                        <span className="text-[#667085]">v{bt.strategyVersionNumber}</span>
                      </td>
                      <td className="px-3 py-2 text-[#98a2b3]">
                        {bt.symbol} {bt.timeframe}
                      </td>
                      <td className="px-3 py-2 text-right">{bt.metrics.totalTrades ?? 0}</td>
                      <td className="px-3 py-2 text-right">
                        {formatPercent(bt.metrics.winRate, 1)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right ${
                          (bt.metrics.netPnl ?? 0) >= 0
                            ? "text-[#10b981]"
                            : "text-[#ef4444]"
                        }`}
                      >
                        {formatCurrency(bt.metrics.netPnl)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Recent Analysis History"
            subtitle="Saved deterministic & AI research reports"
            right={
              <Link
                href="/chart-analysis"
                className="text-[11px] text-[#60a5fa] hover:underline"
              >
                Analyze
              </Link>
            }
          />
          {recentAnalyses.length === 0 ? (
            <EmptyState
              icon={<Database className="h-5 w-5" />}
              title={userId ? "No saved analysis records yet" : "Sign in to view history"}
              description="Saved market analysis reports grounded in verified candles appear here."
            />
          ) : (
            <div className="divide-y divide-[#1f242e]">
              {recentAnalyses.map((rec) => (
                <div
                  key={rec.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[#e8ecf1]">
                      {rec.symbol} • {rec.timeframe.toUpperCase()}
                    </div>
                    <div className="text-[10px] text-[#667085] truncate">
                      {rec.candleCount} candles • {rec.provider} •{" "}
                      {formatUtcTimestamp(rec.createdAt)}
                    </div>
                  </div>
                  <Badge variant="accent">{rec.analysisType.replace("_", " ")}</Badge>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
