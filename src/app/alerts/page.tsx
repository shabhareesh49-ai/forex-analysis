"use client";

import * as React from "react";
import { Bell, Plus, Play, ShieldAlert, Trash2 } from "lucide-react";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Panel,
  PanelHeader,
  Select,
} from "@/components/ui/primitives";
import { formatInstrumentPrice } from "@/lib/constants/instruments";
import { formatNumber, formatUtcTimestamp } from "@/lib/utils";
import type { BacktestRunResult } from "@/types/backtest";
import type { AlertConfigRecord, SignalEventRecord } from "@/types/domain";
import { SUPPORTED_INSTRUMENTS, SUPPORTED_TIMEFRAMES, type InstrumentSymbol, type Timeframe } from "@/types/market";
import type { StrategyRecord } from "@/types/strategy";

export default function AlertsPage() {
  const { userId, status, symbol: activeSymbol, timeframe: activeTf } = useTerminal();

  const [alerts, setAlerts] = React.useState<AlertConfigRecord[]>([]);
  const [signals, setSignals] = React.useState<SignalEventRecord[]>([]);
  const [strategies, setStrategies] = React.useState<StrategyRecord[]>([]);
  const [backtests, setBacktests] = React.useState<BacktestRunResult[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [evaluating, setEvaluating] = React.useState(false);

  const [name, setName] = React.useState("");
  const [symbol, setSymbol] = React.useState<InstrumentSymbol>(activeSymbol);
  const [timeframe, setTimeframe] = React.useState<Timeframe>(activeTf);
  const [strategyVersionId, setStrategyVersionId] = React.useState("");
  const [verifiedBacktestId, setVerifiedBacktestId] = React.useState("");
  const [draftLinks, setDraftLinks] = React.useState<
    Record<string, { strategyVersionId: string; verifiedBacktestId: string }>
  >({});

  const strategyVersionLabelById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const s of strategies) {
      for (const v of s.versions ?? []) {
        map.set(v.id, `${s.name} v${v.versionNumber}`);
      }
    }
    return map;
  }, [strategies]);

  const backtestLabelById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const bt of backtests) {
      map.set(bt.id, `${bt.symbol} ${bt.timeframe.toUpperCase()} (${bt.candleCount} bars)`);
    }
    return map;
  }, [backtests]);

  const loadAll = React.useCallback(async () => {
    if (!userId) return;
    const [aRes, sRes, bRes] = await Promise.all([
      fetch("/api/alerts", { cache: "no-store" }),
      fetch("/api/strategies", { cache: "no-store" }),
      fetch("/api/backtests", { cache: "no-store" }),
    ]);
    if (aRes.ok) {
      const data = (await aRes.json()) as {
        alerts?: AlertConfigRecord[];
        signals?: SignalEventRecord[];
      };
      const loadedAlerts = data.alerts ?? [];
      setAlerts(loadedAlerts);
      setSignals(data.signals ?? []);
      setDraftLinks((prev) => {
        const next: Record<string, { strategyVersionId: string; verifiedBacktestId: string }> = {};
        for (const a of loadedAlerts) {
          next[a.id] = prev[a.id] ?? {
            strategyVersionId: a.strategyVersionId ?? "",
            verifiedBacktestId: a.verifiedBacktestId ?? "",
          };
        }
        return next;
      });
    }
    if (sRes.ok) {
      const data = (await sRes.json()) as { strategies?: StrategyRecord[] };
      setStrategies(data.strategies ?? []);
    }
    if (bRes.ok) {
      const data = (await bRes.json()) as { runs?: BacktestRunResult[] };
      setBacktests(data.runs ?? []);
    }
  }, [userId]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const createAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!userId) {
      setError("Sign in with Supabase to create alert configurations.");
      return;
    }

    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          symbol,
          timeframe,
          strategyVersionId: strategyVersionId || null,
          verifiedBacktestId: verifiedBacktestId || null,
          requireClosedCandle: true,
          isActive: false, // Always created inactive until explicitly verified and enabled
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || `Failed to create alert config (HTTP ${res.status}).`);
        return;
      }
      setName("");
      setNotice("Alert configuration saved as INACTIVE. Link a completed historical backtest and live data provider to enable.");
      await loadAll();
    } catch {
      setError("Unable to reach server (/api/alerts). Confirm npm.cmd run dev is running and refresh the page.");
    }
  };

  const saveLinks = async (alert: AlertConfigRecord) => {
    setError(null);
    setNotice(null);
    const draft = draftLinks[alert.id] ?? {
      strategyVersionId: alert.strategyVersionId ?? "",
      verifiedBacktestId: alert.verifiedBacktestId ?? "",
    };
    try {
      const res = await fetch(`/api/alerts/${alert.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          strategyVersionId: draft.strategyVersionId || null,
          verifiedBacktestId: draft.verifiedBacktestId || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || `Failed to update alert links (HTTP ${res.status}).`);
        return;
      }
      setNotice(`Updated links for "${alert.name}".`);
      await loadAll();
    } catch {
      setError("Unable to reach server (/api/alerts). Confirm npm.cmd run dev is running and refresh the page.");
    }
  };

  const toggleActive = async (alert: AlertConfigRecord) => {
    setError(null);
    setNotice(null);
    const draft = draftLinks[alert.id];
    const nextStrategyVersionId = draft?.strategyVersionId ?? alert.strategyVersionId ?? "";
    const nextBacktestId = draft?.verifiedBacktestId ?? alert.verifiedBacktestId ?? "";

    try {
      const res = await fetch(`/api/alerts/${alert.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isActive: !alert.isActive,
          ...(!alert.isActive
            ? {
                strategyVersionId: nextStrategyVersionId || null,
                verifiedBacktestId: nextBacktestId || null,
              }
            : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || `Cannot change alert state (HTTP ${res.status}).`);
        return;
      }
      await loadAll();
    } catch {
      setError("Unable to reach server (/api/alerts). Confirm npm.cmd run dev is running and refresh the page.");
    }
  };

  const removeAlert = async (id: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/alerts/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error || `Failed to delete alert (HTTP ${res.status}).`);
        return;
      }
      await loadAll();
    } catch {
      setError("Unable to reach server (/api/alerts). Confirm npm.cmd run dev is running and refresh the page.");
    }
  };

  const evaluateAlerts = async () => {
    setEvaluating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/alerts/evaluate", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        evaluated?: number;
        emittedCount?: number;
        note?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Evaluation failed.");
        return;
      }
      setNotice(
        json.note ??
          `Evaluated ${json.evaluated ?? 0} alert(s) on closed candles; emitted ${json.emittedCount ?? 0} research alert(s).`
      );
      await loadAll();
    } finally {
      setEvaluating(false);
    }
  };

  const gateReady = Boolean(status?.marketDataConfigured && backtests.length > 0);

  return (
    <div className="space-y-3">
      {/* Safety Gate Banner */}
      <div className="rounded-md border border-[#f59e0b]/30 bg-[#f59e0b]/5 px-3.5 py-2.5 text-[11px] text-[#fbbf24] flex items-start gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          <div className="font-medium">
            Research Alert Gate: {gateReady ? "Prerequisites Met" : "Inactive / Gated"}
          </div>
          <p className="text-[#fbbf24]/80 mt-0.5">
            Alerts never activate unverified live signals. Database and server checks enforce both a configured real market data provider and a completed historical backtest (minimum 60 genuine candles). Closed candles are used by default. Signals are strategy-generated research alerts, not guaranteed predictions.
          </p>
        </div>
      </div>

      {/* Create Alert Config */}
      <Panel>
        <PanelHeader
          title="Configure Alert Rule"
          subtitle="All new rules initialize in inactive state"
          right={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void evaluateAlerts()}
              disabled={evaluating || !userId || !gateReady}
            >
              <Play className="h-3 w-3" />
              {evaluating ? "Evaluating..." : "Evaluate Active Alerts"}
            </Button>
          }
        />
        <form onSubmit={createAlert} className="p-4 space-y-3">
          {error ? (
            <div className="rounded border border-[#ef4444]/30 bg-[#ef4444]/10 p-2.5 text-[11px] text-[#ef4444]">
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="rounded border border-[#10b981]/30 bg-[#10b981]/10 p-2.5 text-[11px] text-[#10b981]">
              {notice}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Alert Name</label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. EUR/USD 1H Research Alert"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Instrument</label>
              <Select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value as InstrumentSymbol)}
              >
                {SUPPORTED_INSTRUMENTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Timeframe</label>
              <Select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as Timeframe)}
              >
                {SUPPORTED_TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf.toUpperCase()}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Strategy Version</label>
              <Select
                value={strategyVersionId}
                onChange={(e) => setStrategyVersionId(e.target.value)}
              >
                <option value="">Select saved strategy...</option>
                {strategies.flatMap((s) =>
                  (s.versions ?? []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {s.name} v{v.versionNumber}
                    </option>
                  ))
                )}
              </Select>
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">
                Verified Backtest Run
              </label>
              <Select
                value={verifiedBacktestId}
                onChange={(e) => setVerifiedBacktestId(e.target.value)}
              >
                <option value="">None (stays inactive)</option>
                {backtests.map((bt) => (
                  <option key={bt.id} value={bt.id}>
                    {bt.symbol} {bt.timeframe} ({bt.candleCount} bars)
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <Button type="submit" size="sm">
            <Plus className="h-3.5 w-3.5" /> Save Alert Configuration
          </Button>
        </form>
      </Panel>

      {/* Alert Configurations */}
      <Panel>
        <PanelHeader title="Alert Rules" subtitle={`${alerts.length} configured`} />
        {alerts.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title="No alert rules configured"
            description="Create an alert rule above to define the database record. Activation remains locked until verified data and backtesting pass."
          />
        ) : (
          <div className="divide-y divide-[#1f242e]">
            {alerts.map((a) => {
              const draft = draftLinks[a.id] ?? {
                strategyVersionId: a.strategyVersionId ?? "",
                verifiedBacktestId: a.verifiedBacktestId ?? "",
              };
              const savedStrategyLabel = a.strategyVersionId
                ? strategyVersionLabelById.get(a.strategyVersionId) ?? "Linked strategy"
                : null;
              const savedBacktestLabel = a.verifiedBacktestId
                ? backtestLabelById.get(a.verifiedBacktestId) ?? "Linked backtest"
                : null;
              const linksDirty =
                draft.strategyVersionId !== (a.strategyVersionId ?? "") ||
                draft.verifiedBacktestId !== (a.verifiedBacktestId ?? "");
              const canActivate = Boolean(
                draft.strategyVersionId && draft.verifiedBacktestId
              );

              return (
                <div key={a.id} className="px-3.5 py-3 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[#e8ecf1]">{a.name}</span>
                        <Badge variant={a.isActive ? "bull" : "warn"}>
                          {a.isActive ? "Active" : "Inactive"}
                        </Badge>
                        <span className="font-mono text-[11px] text-[#98a2b3]">
                          {a.symbol} • {a.timeframe.toUpperCase()}
                        </span>
                        <Badge variant={savedStrategyLabel ? "accent" : "neutral"}>
                          {savedStrategyLabel ? `Strategy: ${savedStrategyLabel}` : "No strategy"}
                        </Badge>
                        <Badge variant={savedBacktestLabel ? "accent" : "neutral"}>
                          {savedBacktestLabel ? `Backtest: ${savedBacktestLabel}` : "No backtest"}
                        </Badge>
                      </div>
                      <div className="text-[10px] text-[#667085] mt-1">{a.lastStatusNote}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {linksDirty ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void saveLinks(a)}
                        >
                          Save Links
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant={a.isActive ? "secondary" : canActivate ? "bull" : "secondary"}
                        onClick={() => void toggleActive(a)}
                      >
                        {a.isActive ? "Pause" : canActivate ? "Activate" : "Attempt Activate"}
                      </Button>
                      <button
                        onClick={() => void removeAlert(a.id)}
                        className="p-1 text-[#667085] hover:text-[#ef4444] cursor-pointer"
                        aria-label="Delete alert"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inline link editors so rules can be updated without deleting */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[10px] text-[#667085] mb-1">
                        Linked Strategy Version
                      </label>
                      <Select
                        value={draft.strategyVersionId}
                        onChange={(e) =>
                          setDraftLinks((prev) => ({
                            ...prev,
                            [a.id]: { ...draft, strategyVersionId: e.target.value },
                          }))
                        }
                      >
                        <option value="">None — select strategy version...</option>
                        {strategies.flatMap((s) =>
                          (s.versions ?? []).map((v) => (
                            <option key={v.id} value={v.id}>
                              {s.name} v{v.versionNumber}
                            </option>
                          ))
                        )}
                      </Select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#667085] mb-1">
                        Linked Verified Backtest Run
                      </label>
                      <Select
                        value={draft.verifiedBacktestId}
                        onChange={(e) =>
                          setDraftLinks((prev) => ({
                            ...prev,
                            [a.id]: { ...draft, verifiedBacktestId: e.target.value },
                          }))
                        }
                      >
                        <option value="">None — select completed backtest...</option>
                        {backtests.map((bt) => (
                          <option key={bt.id} value={bt.id}>
                            {bt.symbol} {bt.timeframe.toUpperCase()} ({bt.candleCount} bars)
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {/* Emitted Signal Events */}
      <Panel>
        <PanelHeader
          title="Strategy-Generated Research Alerts"
          subtitle="Closed-candle events only — not guaranteed predictions"
        />
        {signals.length === 0 ? (
          <EmptyState
            title="No research alerts emitted"
            description="No live signal alerts have been generated."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px]">
                <tr>
                  <th className="text-left px-3 py-2">Candle (UTC)</th>
                  <th className="text-left px-3 py-2">Pair</th>
                  <th className="text-left px-3 py-2">Dir</th>
                  <th className="text-right px-3 py-2">Entry Ref</th>
                  <th className="text-right px-3 py-2">SL / TP</th>
                  <th className="text-right px-3 py-2">R:R</th>
                  <th className="text-left px-3 py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f242e] font-mono tabular-nums">
                {signals.map((sig) => (
                  <tr key={sig.id}>
                    <td className="px-3 py-2 text-[#98a2b3]">
                      {formatUtcTimestamp(sig.candleTimestamp)}
                    </td>
                    <td className="px-3 py-2">
                      {sig.symbol} {sig.timeframe}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={sig.direction === "long" ? "bull" : "bear"}>
                        {sig.direction}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {formatInstrumentPrice(sig.entryReference, sig.symbol)}
                    </td>
                    <td className="px-3 py-2 text-right text-[#98a2b3]">
                      {formatInstrumentPrice(sig.stopLoss, sig.symbol)} /{" "}
                      {formatInstrumentPrice(sig.takeProfit, sig.symbol)}
                    </td>
                    <td className="px-3 py-2 text-right">{formatNumber(sig.riskReward, 2)}</td>
                    <td className="px-3 py-2 font-sans text-[#98a2b3]">{sig.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
