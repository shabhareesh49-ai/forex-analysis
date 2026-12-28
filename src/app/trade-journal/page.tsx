"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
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
  Textarea,
} from "@/components/ui/primitives";
import { formatInstrumentPrice } from "@/lib/constants/instruments";
import { formatCurrency, formatNumber, formatPercent, formatUtcTimestamp } from "@/lib/utils";
import type { JournalOutcome, TradeJournalEntry } from "@/types/domain";
import {
  SUPPORTED_INSTRUMENTS,
  SUPPORTED_TIMEFRAMES,
  type InstrumentSymbol,
  type Timeframe,
} from "@/types/market";
import type { StrategyRecord } from "@/types/strategy";

export default function TradeJournalPage() {
  const { userId, symbol: activeSymbol, timeframe: activeTf } = useTerminal();

  const [entries, setEntries] = React.useState<TradeJournalEntry[]>([]);
  const [strategies, setStrategies] = React.useState<StrategyRecord[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [form, setForm] = React.useState({
    symbol: activeSymbol as InstrumentSymbol,
    direction: "long" as "long" | "short",
    timeframe: activeTf as Timeframe,
    strategyId: "",
    entryTime: new Date().toISOString().slice(0, 16),
    exitTime: "",
    entryPrice: "",
    exitPrice: "",
    stopLoss: "",
    takeProfit: "",
    positionSize: "0.10",
    riskAmount: "100",
    riskPct: "1.0",
    outcome: "open" as JournalOutcome,
    pnl: "",
    notes: "",
  });

  const loadData = React.useCallback(async () => {
    if (!userId) {
      setEntries([]);
      return;
    }
    const [jRes, sRes] = await Promise.all([
      fetch("/api/journal", { cache: "no-store" }),
      fetch("/api/strategies", { cache: "no-store" }),
    ]);
    if (jRes.ok) {
      const data = (await jRes.json()) as { entries?: TradeJournalEntry[] };
      setEntries(data.entries ?? []);
    }
    if (sRes.ok) {
      const data = (await sRes.json()) as { strategies?: StrategyRecord[] };
      setStrategies(data.strategies ?? []);
    }
  }, [userId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const submitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (!userId) {
        setError("Sign in with Supabase to save manual trade journal entries.");
        return;
      }

      const entryPrice = Number(form.entryPrice);
      const stopLoss = Number(form.stopLoss);
      const takeProfit = Number(form.takeProfit);
      const exitPrice = form.exitPrice ? Number(form.exitPrice) : null;
      const riskAmount = Number(form.riskAmount) || 0;
      const pnl = form.pnl ? Number(form.pnl) : null;
      const rMultiple =
        pnl !== null && riskAmount > 0 ? pnl / riskAmount : null;

      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: form.symbol,
          direction: form.direction,
          timeframe: form.timeframe,
          strategyId: form.strategyId || null,
          entryTime: new Date(form.entryTime).toISOString(),
          exitTime: form.exitTime ? new Date(form.exitTime).toISOString() : null,
          entryPrice,
          exitPrice,
          stopLoss,
          takeProfit,
          positionSize: Number(form.positionSize),
          riskAmount,
          riskPct: Number(form.riskPct) || 0,
          outcome: form.outcome,
          pnl,
          rMultiple,
          notes: form.notes,
        }),
      });

      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save trade record.");
        return;
      }

      setForm((prev) => ({
        ...prev,
        entryPrice: "",
        exitPrice: "",
        stopLoss: "",
        takeProfit: "",
        pnl: "",
        notes: "",
      }));
      await loadData();
    } catch {
      setError("Network error saving trade record.");
    } finally {
      setSaving(false);
    }
  };

  const deleteEntry = async (id: string) => {
    await fetch(`/api/journal/${id}`, { method: "DELETE" });
    await loadData();
  };

  const closed = entries.filter((e) => e.outcome === "win" || e.outcome === "loss" || e.outcome === "breakeven");
  const wins = entries.filter((e) => e.outcome === "win");
  const totalPnl = entries.reduce((acc, e) => acc + (e.pnl ?? 0), 0);
  const winRate = closed.length > 0 ? (wins.length / closed.length) * 100 : null;

  return (
    <div className="space-y-3">
      {/* Journal Metrics */}
      <Panel>
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1f242e]">
          <StatCell label="Total Records" value={String(entries.length)} />
          <StatCell
            label="Closed Trades"
            value={String(closed.length)}
            subvalue={`${wins.length} wins`}
          />
          <StatCell
            label="Win Rate"
            value={winRate !== null ? formatPercent(winRate, 1) : "—"}
          />
          <StatCell
            label="Realized P&L"
            value={formatCurrency(totalPnl)}
            tone={totalPnl >= 0 ? "bull" : "bear"}
          />
        </div>
      </Panel>

      {/* Manual Trade Entry Form */}
      <Panel>
        <PanelHeader
          title="Log Manual Trade"
          subtitle="Record your own executed research trades manually (no broker connection)"
        />
        <form onSubmit={submitEntry} className="p-4 space-y-3">
          {error ? (
            <div className="rounded border border-[#ef4444]/30 bg-[#ef4444]/10 p-2.5 text-[11px] text-[#ef4444]">
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Instrument</label>
              <Select
                value={form.symbol}
                onChange={(e) =>
                  setForm((p) => ({ ...p, symbol: e.target.value as InstrumentSymbol }))
                }
              >
                {SUPPORTED_INSTRUMENTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Direction</label>
              <Select
                value={form.direction}
                onChange={(e) =>
                  setForm((p) => ({ ...p, direction: e.target.value as "long" | "short" }))
                }
              >
                <option value="long">Long</option>
                <option value="short">Short</option>
              </Select>
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Timeframe</label>
              <Select
                value={form.timeframe}
                onChange={(e) =>
                  setForm((p) => ({ ...p, timeframe: e.target.value as Timeframe }))
                }
              >
                {SUPPORTED_TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf.toUpperCase()}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Strategy Used</label>
              <Select
                value={form.strategyId}
                onChange={(e) => setForm((p) => ({ ...p, strategyId: e.target.value }))}
              >
                <option value="">Manual / Unassigned</option>
                {strategies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Entry Time</label>
              <Input
                type="datetime-local"
                required
                value={form.entryTime}
                onChange={(e) => setForm((p) => ({ ...p, entryTime: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Outcome</label>
              <Select
                value={form.outcome}
                onChange={(e) =>
                  setForm((p) => ({ ...p, outcome: e.target.value as JournalOutcome }))
                }
              >
                <option value="open">Open</option>
                <option value="win">Win</option>
                <option value="loss">Loss</option>
                <option value="breakeven">Breakeven</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </div>

            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Entry Price</label>
              <Input
                type="number"
                step="any"
                required
                value={form.entryPrice}
                onChange={(e) => setForm((p) => ({ ...p, entryPrice: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Exit Price</label>
              <Input
                type="number"
                step="any"
                value={form.exitPrice}
                onChange={(e) => setForm((p) => ({ ...p, exitPrice: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Stop Loss</label>
              <Input
                type="number"
                step="any"
                required
                value={form.stopLoss}
                onChange={(e) => setForm((p) => ({ ...p, stopLoss: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Take Profit</label>
              <Input
                type="number"
                step="any"
                required
                value={form.takeProfit}
                onChange={(e) => setForm((p) => ({ ...p, takeProfit: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Position Size (lots)</label>
              <Input
                type="number"
                step="any"
                required
                value={form.positionSize}
                onChange={(e) => setForm((p) => ({ ...p, positionSize: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#98a2b3] mb-1">Risk ($) / P&amp;L ($)</label>
              <div className="flex gap-1">
                <Input
                  type="number"
                  step="any"
                  placeholder="Risk"
                  value={form.riskAmount}
                  onChange={(e) => setForm((p) => ({ ...p, riskAmount: e.target.value }))}
                />
                <Input
                  type="number"
                  step="any"
                  placeholder="P&L"
                  value={form.pnl}
                  onChange={(e) => setForm((p) => ({ ...p, pnl: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-[#98a2b3] mb-1">Trade Notes</label>
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Setup rationale, execution quality, session context..."
            />
          </div>

          <Button type="submit" size="sm" disabled={saving}>
            <Plus className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Add Journal Entry"}
          </Button>
        </form>
      </Panel>

      {/* Journal Table */}
      <Panel>
        <PanelHeader title="Trade History" subtitle={`${entries.length} manual record(s)`} />
        {entries.length === 0 ? (
          <EmptyState
            title={userId ? "No journal entries yet" : "Sign in to load your private journal"}
            description="Your manual trade records are stored privately in Supabase with Row Level Security."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px]">
                <tr>
                  <th className="text-left px-3 py-2">Date (UTC)</th>
                  <th className="text-left px-3 py-2">Pair</th>
                  <th className="text-left px-3 py-2">Dir</th>
                  <th className="text-right px-3 py-2">Entry</th>
                  <th className="text-right px-3 py-2">SL / TP</th>
                  <th className="text-right px-3 py-2">Size</th>
                  <th className="text-left px-3 py-2">Outcome</th>
                  <th className="text-right px-3 py-2">P&amp;L / R</th>
                  <th className="text-left px-3 py-2">Notes</th>
                  <th className="text-right px-3 py-2">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f242e] font-mono tabular-nums">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#14171d]">
                    <td className="px-3 py-2 text-[#98a2b3]">
                      {formatUtcTimestamp(entry.entryTime)}
                    </td>
                    <td className="px-3 py-2 font-semibold">{entry.symbol}</td>
                    <td className="px-3 py-2">
                      <Badge variant={entry.direction === "long" ? "bull" : "bear"}>
                        {entry.direction}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {formatInstrumentPrice(entry.entryPrice, entry.symbol)}
                    </td>
                    <td className="px-3 py-2 text-right text-[#98a2b3]">
                      {formatInstrumentPrice(entry.stopLoss, entry.symbol)} /{" "}
                      {formatInstrumentPrice(entry.takeProfit, entry.symbol)}
                    </td>
                    <td className="px-3 py-2 text-right">{entry.positionSize}</td>
                    <td className="px-3 py-2">
                      <Badge
                        variant={
                          entry.outcome === "win"
                            ? "bull"
                            : entry.outcome === "loss"
                              ? "bear"
                              : "neutral"
                        }
                      >
                        {entry.outcome}
                      </Badge>
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${
                        entry.pnl === null
                          ? "text-[#667085]"
                          : entry.pnl >= 0
                            ? "text-[#10b981]"
                            : "text-[#ef4444]"
                      }`}
                    >
                      {formatCurrency(entry.pnl)}{" "}
                      {entry.rMultiple !== null ? `(${formatNumber(entry.rMultiple, 2)}R)` : ""}
                    </td>
                    <td className="px-3 py-2 font-sans text-[#98a2b3] max-w-xs truncate">
                      {entry.notes || "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        onClick={() => void deleteEntry(entry.id)}
                        className="p-1 text-[#667085] hover:text-[#ef4444] cursor-pointer"
                        aria-label="Delete journal entry"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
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
