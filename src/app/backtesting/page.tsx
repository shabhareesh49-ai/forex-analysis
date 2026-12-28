"use client";

import * as React from "react";
import { AlertTriangle, Play } from "lucide-react";
import { CandlestickChart } from "@/components/charts/candlestick-chart";
import {
  DrawdownChart,
  EquityCurveChart,
  MonthlyReturnsChart,
} from "@/components/charts/equity-drawdown-charts";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Panel,
  PanelHeader,
  Select,
  StatCell,
} from "@/components/ui/primitives";
import { PROVIDER_LABELS, formatInstrumentPrice } from "@/lib/constants/instruments";
import { formatCurrency, formatNumber, formatPercent, formatUtcTimestamp } from "@/lib/utils";
import type { BacktestRunResult } from "@/types/backtest";
import { SUPPORTED_TIMEFRAMES, type Candle, type Timeframe } from "@/types/market";
import type { StrategyRecord } from "@/types/strategy";

export default function BacktestingPage() {
  const { symbol, timeframe, userId } = useTerminal();

  const [strategies, setStrategies] = React.useState<StrategyRecord[]>([]);
  const [savedRuns, setSavedRuns] = React.useState<BacktestRunResult[]>([]);
  const [selectedVersionId, setSelectedVersionId] = React.useState<string>("");
  const [btTimeframe, setBtTimeframe] = React.useState<Timeframe>(timeframe);
  const [limit, setLimit] = React.useState(500);
  const [initialCapital, setInitialCapital] = React.useState(10000);
  const [riskPerTradePct, setRiskPerTradePct] = React.useState(1.0);
  const [spreadPips, setSpreadPips] = React.useState(1.2);
  const [commissionPerLot, setCommissionPerLot] = React.useState(0);
  const [slippagePips, setSlippagePips] = React.useState(0.2);
  const [outOfSampleSplitPct, setOutOfSampleSplitPct] = React.useState(25);
  const [walkForwardFolds, setWalkForwardFolds] = React.useState(3);

  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<BacktestRunResult | null>(null);
  const [candles, setCandles] = React.useState<Candle[]>([]);

  React.useEffect(() => {
    setBtTimeframe(timeframe);
  }, [timeframe]);

  const loadUserRecords = React.useCallback(async () => {
    if (!userId) return;
    const [sRes, bRes] = await Promise.all([
      fetch("/api/strategies", { cache: "no-store" }),
      fetch("/api/backtests", { cache: "no-store" }),
    ]);
    if (sRes.ok) {
      const data = (await sRes.json()) as { strategies?: StrategyRecord[] };
      setStrategies(data.strategies ?? []);
    }
    if (bRes.ok) {
      const data = (await bRes.json()) as { runs?: BacktestRunResult[] };
      setSavedRuns(data.runs ?? []);
    }
  }, [userId]);

  React.useEffect(() => {
    void loadUserRecords();
  }, [loadUserRecords]);

  const runBacktest = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/backtests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          strategyVersionId: selectedVersionId || undefined,
          symbol,
          timeframe: btTimeframe,
          limit,
          initialCapital,
          riskPerTradePct,
          spreadPips,
          commissionPerLot,
          slippagePips,
          executionAssumption: "conservative_sl_first",
          outOfSampleSplitPct,
          walkForwardFolds,
        }),
      });

      const json = (await res.json()) as {
        result?: BacktestRunResult;
        candles?: Candle[];
        error?: string;
      };

      if (!res.ok || !json.result) {
        setResult(null);
        setCandles([]);
        setError(json.error || "Backtest failed.");
        return;
      }

      setResult(json.result);
      setCandles(json.candles ?? []);
      await loadUserRecords();
    } catch {
      setError("Network error running backtest.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Config Panel */}
      <Panel>
        <PanelHeader
          title="Historical Backtesting"
          subtitle="Zero-lookahead next-bar-open simulation on genuine provider candles only (conservative SL-first rule on ambiguous bars)"
          right={
            <Button size="sm" onClick={() => void runBacktest()} disabled={running}>
              <Play className="h-3 w-3" />
              {running ? "Running..." : "Run Backtest"}
            </Button>
          }
        />
        <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          <div className="col-span-2">
            <label className="block text-[10px] text-[#98a2b3] mb-1">Strategy Version</label>
            <Select
              value={selectedVersionId}
              onChange={(e) => setSelectedVersionId(e.target.value)}
            >
              <option value="">Example Research Preset (EMA 20/50 + RSI + ATR)</option>
              {strategies.flatMap((s) =>
                (s.versions ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {s.name} (v{v.versionNumber})
                  </option>
                ))
              )}
            </Select>
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">Timeframe</label>
            <Select
              value={btTimeframe}
              onChange={(e) => setBtTimeframe(e.target.value as Timeframe)}
            >
              {SUPPORTED_TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf.toUpperCase()}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">Candles</label>
            <Input
              type="number"
              min={100}
              max={5000}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">Capital ($)</label>
            <Input
              type="number"
              value={initialCapital}
              onChange={(e) => setInitialCapital(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">Risk %</label>
            <Input
              type="number"
              step="0.1"
              value={riskPerTradePct}
              onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">Spread (pips)</label>
            <Input
              type="number"
              step="0.1"
              value={spreadPips}
              onChange={(e) => setSpreadPips(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">Slippage (pips)</label>
            <Input
              type="number"
              step="0.1"
              value={slippagePips}
              onChange={(e) => setSlippagePips(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">Comm ($/lot)</label>
            <Input
              type="number"
              step="0.5"
              value={commissionPerLot}
              onChange={(e) => setCommissionPerLot(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">OOS Split %</label>
            <Input
              type="number"
              min={0}
              max={50}
              value={outOfSampleSplitPct}
              onChange={(e) => setOutOfSampleSplitPct(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">WF Folds</label>
            <Input
              type="number"
              min={0}
              max={6}
              value={walkForwardFolds}
              onChange={(e) => setWalkForwardFolds(Number(e.target.value))}
            />
          </div>
        </div>
        {error ? (
          <div className="border-t border-[#1f242e] bg-[#ef4444]/10 px-3.5 py-2.5 text-[11px] text-[#ef4444]">
            {error}
          </div>
        ) : null}
      </Panel>

      {result ? (
        <>
          {/* Sample & Gap Warnings */}
          {result.sampleWarning || result.missingCandleWarnings.length > 0 ? (
            <div className="rounded-md border border-[#f59e0b]/30 bg-[#f59e0b]/5 px-3.5 py-2.5 text-[11px] text-[#fbbf24] space-y-1">
              {result.sampleWarning ? (
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{result.sampleWarning}</span>
                </div>
              ) : null}
              {result.missingCandleWarnings.length > 0 ? (
                <div>
                  Missing candle warnings: {result.missingCandleWarnings.join(" | ")}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Provenance Metadata */}
          <Panel>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#1f242e]">
              <StatCell
                label="Net P&L"
                value={formatCurrency(result.metrics.netPnl)}
                subvalue={formatPercent(result.metrics.netReturnPct, 2, true)}
                tone={result.metrics.netPnl >= 0 ? "bull" : "bear"}
              />
              <StatCell
                label="Win Rate"
                value={formatPercent(result.metrics.winRate, 1)}
                subvalue={`${result.metrics.winningTrades}W / ${result.metrics.losingTrades}L (${result.metrics.totalTrades} total)`}
              />
              <StatCell
                label="Profit Factor"
                value={
                  result.metrics.profitFactor !== null
                    ? formatNumber(result.metrics.profitFactor, 2)
                    : "∞"
                }
                subvalue={`Avg R:R ${formatNumber(result.metrics.avgRewardRisk, 2)}`}
              />
              <StatCell
                label="Max Drawdown"
                value={formatPercent(result.metrics.maxDrawdownPct, 2)}
                subvalue={formatCurrency(result.metrics.maxDrawdownAmount)}
                tone="bear"
              />
              <StatCell
                label="Expectancy"
                value={formatCurrency(result.metrics.expectancy)}
                subvalue={`${formatNumber(result.metrics.expectancyR, 2)} R / trade`}
              />
              <StatCell
                label="Avg Duration"
                value={`${formatNumber(result.metrics.avgTradeDurationBars, 1)} bars`}
                subvalue={`${result.metrics.ambiguousBarCount} ambiguous SL-first`}
              />
            </div>
            <div className="border-t border-[#1f242e] bg-[#0b0d11] px-3.5 py-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#98a2b3]">
              <span>Provider: {PROVIDER_LABELS[result.provider] ?? result.provider}</span>
              <span>Candles: {result.candleCount}</span>
              <span>
                Period: {result.startDate.slice(0, 10)} → {result.endDate.slice(0, 10)}
              </span>
              <span>Spread: {result.spreadPips} pips</span>
              <span>Slippage: {result.slippagePips} pips</span>
              <span>Assumption: {result.executionAssumption}</span>
              <span>
                Strategy: {result.strategyName} v{result.strategyVersionNumber}
              </span>
            </div>
          </Panel>

          {/* Historical Chart with Trade Markers */}
          {candles.length > 0 ? (
            <Panel>
              <PanelHeader
                title={`${result.symbol} • ${result.timeframe.toUpperCase()} Execution Markers`}
                subtitle="Arrows mark entries; circles mark exits"
              />
              <CandlestickChart
                symbol={result.symbol}
                candles={candles}
                trades={result.trades}
                height={340}
              />
            </Panel>
          ) : null}

          {/* Equity Curve, Drawdown, Monthly Returns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <Panel>
              <PanelHeader title="Equity Curve" subtitle="USD account balance" />
              <div className="p-2">
                <EquityCurveChart data={result.equityCurve} />
              </div>
            </Panel>
            <Panel>
              <PanelHeader title="Drawdown Curve" subtitle="Peak-to-trough %" />
              <div className="p-2">
                <DrawdownChart data={result.equityCurve} />
              </div>
            </Panel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <Panel>
              <PanelHeader title="Monthly Performance" subtitle="Closed trade P&L by UTC month" />
              <div className="p-2">
                <MonthlyReturnsChart data={result.monthlyReturns} />
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Long vs Short Breakdown" />
              <div className="p-3.5 grid grid-cols-2 gap-3 text-xs">
                {(["long", "short"] as const).map((side) => {
                  const st =
                    side === "long" ? result.metrics.longStats : result.metrics.shortStats;
                  return (
                    <div
                      key={side}
                      className="rounded border border-[#1f242e] bg-[#0b0d11] p-3 space-y-1.5"
                    >
                      <Badge variant={side === "long" ? "bull" : "bear"}>{side}</Badge>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#98a2b3]">Trades</span>
                        <span className="font-mono">{st.trades}</span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#98a2b3]">Win Rate</span>
                        <span className="font-mono">{formatPercent(st.winRate, 1)}</span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#98a2b3]">Net P&amp;L</span>
                        <span
                          className={`font-mono ${
                            st.netPnl >= 0 ? "text-[#10b981]" : "text-[#ef4444]"
                          }`}
                        >
                          {formatCurrency(st.netPnl)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#98a2b3]">Profit Factor</span>
                        <span className="font-mono">
                          {st.profitFactor !== null ? formatNumber(st.profitFactor, 2) : "∞"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>

          {/* Walk-Forward Summary */}
          {result.walkForwardSummary && result.walkForwardSummary.length > 0 ? (
            <Panel>
              <PanelHeader title="Walk-Forward Fold Summary" />
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px]">
                    <tr>
                      <th className="text-left px-3 py-2">Fold</th>
                      <th className="text-left px-3 py-2">Period</th>
                      <th className="text-right px-3 py-2">Trades</th>
                      <th className="text-right px-3 py-2">Win %</th>
                      <th className="text-right px-3 py-2">Net P&amp;L</th>
                      <th className="text-right px-3 py-2">Max DD %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1f242e] font-mono tabular-nums">
                    {result.walkForwardSummary.map((f) => (
                      <tr key={f.fold}>
                        <td className="px-3 py-2">#{f.fold}</td>
                        <td className="px-3 py-2 text-[#98a2b3]">
                          {f.startDate.slice(0, 10)} → {f.endDate.slice(0, 10)}
                        </td>
                        <td className="px-3 py-2 text-right">{f.trades}</td>
                        <td className="px-3 py-2 text-right">{formatPercent(f.winRate, 1)}</td>
                        <td
                          className={`px-3 py-2 text-right ${
                            f.netPnl >= 0 ? "text-[#10b981]" : "text-[#ef4444]"
                          }`}
                        >
                          {formatCurrency(f.netPnl)}
                        </td>
                        <td className="px-3 py-2 text-right text-[#ef4444]">
                          {formatPercent(f.maxDrawdownPct, 2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          ) : null}

          {/* Trade History */}
          <Panel>
            <PanelHeader
              title="Simulated Trade History"
              subtitle={`${result.trades.length} trade(s)`}
            />
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px] sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2">Dir</th>
                    <th className="text-left px-3 py-2">Entry Time (UTC)</th>
                    <th className="text-right px-3 py-2">Entry</th>
                    <th className="text-right px-3 py-2">Exit</th>
                    <th className="text-right px-3 py-2">Lots</th>
                    <th className="text-right px-3 py-2">R</th>
                    <th className="text-right px-3 py-2">Net P&amp;L</th>
                    <th className="text-left px-3 py-2">Exit Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f242e] font-mono tabular-nums">
                  {result.trades.map((t) => (
                    <tr key={t.id} className="hover:bg-[#14171d]">
                      <td className="px-3 py-1.5">
                        <Badge variant={t.direction === "long" ? "bull" : "bear"}>
                          {t.direction}
                        </Badge>
                      </td>
                      <td className="px-3 py-1.5 text-[#98a2b3]">
                        {formatUtcTimestamp(t.entryTime)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {formatInstrumentPrice(t.entryPrice, result.symbol)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {formatInstrumentPrice(t.exitPrice, result.symbol)}
                      </td>
                      <td className="px-3 py-1.5 text-right">{formatNumber(t.positionSize, 2)}</td>
                      <td className="px-3 py-1.5 text-right">{formatNumber(t.rMultiple, 2)}</td>
                      <td
                        className={`px-3 py-1.5 text-right ${
                          t.pnl >= 0 ? "text-[#10b981]" : "text-[#ef4444]"
                        }`}
                      >
                        {formatCurrency(t.pnl)}
                      </td>
                      <td className="px-3 py-1.5 font-sans text-[#98a2b3]">
                        {t.exitReason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      ) : (
        <Panel>
          <EmptyState
            title="No Backtest Results Loaded"
            description="Select a strategy version and click Run Backtest. Genuine historical candles will be pulled from your configured market data provider — fabricated backtest curves are never displayed."
          />
        </Panel>
      )}

      {/* Strategy Comparison (Saved Runs) */}
      {savedRuns.length > 0 ? (
        <Panel>
          <PanelHeader
            title="Strategy Comparison (Saved Runs)"
            subtitle="Previously executed historical backtests persisted in Supabase"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px]">
                <tr>
                  <th className="text-left px-3 py-2">Strategy</th>
                  <th className="text-left px-3 py-2">Instrument</th>
                  <th className="text-left px-3 py-2">Provider</th>
                  <th className="text-right px-3 py-2">Candles</th>
                  <th className="text-right px-3 py-2">Trades</th>
                  <th className="text-right px-3 py-2">Win %</th>
                  <th className="text-right px-3 py-2">PF</th>
                  <th className="text-right px-3 py-2">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f242e] font-mono tabular-nums">
                {savedRuns.map((run) => (
                  <tr key={run.id} className="hover:bg-[#14171d]">
                    <td className="px-3 py-2 font-sans text-[#e8ecf1]">
                      {run.strategyName} v{run.strategyVersionNumber}
                    </td>
                    <td className="px-3 py-2 text-[#98a2b3]">
                      {run.symbol} {run.timeframe}
                    </td>
                    <td className="px-3 py-2 font-sans text-[#98a2b3]">
                      {PROVIDER_LABELS[run.provider] ?? run.provider}
                    </td>
                    <td className="px-3 py-2 text-right">{run.candleCount}</td>
                    <td className="px-3 py-2 text-right">{run.metrics?.totalTrades ?? 0}</td>
                    <td className="px-3 py-2 text-right">
                      {formatPercent(run.metrics?.winRate, 1)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {run.metrics?.profitFactor !== null
                        ? formatNumber(run.metrics?.profitFactor, 2)
                        : "∞"}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${
                        (run.metrics?.netPnl ?? 0) >= 0
                          ? "text-[#10b981]"
                          : "text-[#ef4444]"
                      }`}
                    >
                      {formatCurrency(run.metrics?.netPnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
