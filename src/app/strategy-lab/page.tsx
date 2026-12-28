"use client";

import * as React from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Panel,
  PanelHeader,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import {
  createExampleStrategyDefinition,
  EXAMPLE_RESEARCH_STRATEGY_NAME,
} from "@/lib/strategy/engine";
import { formatUtcTimestamp } from "@/lib/utils";
import { SUPPORTED_TIMEFRAMES, type Timeframe } from "@/types/market";
import type {
  IndicatorId,
  RuleOperator,
  StrategyDefinition,
  StrategyRecord,
  StrategyRuleCondition,
  TradingSession,
} from "@/types/strategy";

const INDICATOR_IDS: IndicatorId[] = [
  "close",
  "ema_9",
  "ema_20",
  "ema_50",
  "ema_200",
  "sma_20",
  "rsi_14",
  "macd_line",
  "macd_signal",
  "macd_histogram",
  "bb_upper",
  "bb_middle",
  "bb_lower",
  "atr_14",
  "adx_14",
  "plus_di",
  "minus_di",
  "stoch_rsi_k",
  "stoch_rsi_d",
  "vwap",
];

const OPERATORS: Array<{ value: RuleOperator; label: string }> = [
  { value: "gt", label: ">" },
  { value: "gte", label: ">=" },
  { value: "lt", label: "<" },
  { value: "lte", label: "<=" },
  { value: "crosses_above", label: "Crosses Above" },
  { value: "crosses_below", label: "Crosses Below" },
];

export default function StrategyLabPage() {
  const { userId, status } = useTerminal();

  const [strategies, setStrategies] = React.useState<StrategyRecord[]>([]);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [name, setName] = React.useState(EXAMPLE_RESEARCH_STRATEGY_NAME);
  const [description, setDescription] = React.useState(
    "Unvalidated research template combining EMA 20/50 trend, RSI 14 momentum, and ATR volatility sizing."
  );
  const [changeNote, setChangeNote] = React.useState("Initial version");
  const [definition, setDefinition] = React.useState<StrategyDefinition>(() =>
    createExampleStrategyDefinition()
  );
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const loadStrategies = React.useCallback(async () => {
    if (!userId) {
      setStrategies([]);
      return;
    }
    try {
      const res = await fetch("/api/strategies", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { strategies?: StrategyRecord[] };
      setStrategies(data.strategies ?? []);
    } catch {
      // ignore
    }
  }, [userId]);

  React.useEffect(() => {
    void loadStrategies();
  }, [loadStrategies]);

  const toggleSession = (session: TradingSession) => {
    setDefinition((prev) => {
      const has = prev.allowedSessions.includes(session);
      const next = has
        ? prev.allowedSessions.filter((s) => s !== session)
        : [...prev.allowedSessions, session];
      return { ...prev, allowedSessions: next.length > 0 ? next : [session] };
    });
  };

  const addRule = (side: "long" | "short", bucket: "entryRules" | "exitRules") => {
    const newRule: StrategyRuleCondition = {
      id: `${bucket}_${side}_${Date.now()}`,
      left: "ema_20",
      operator: side === "long" ? "gt" : "lt",
      right: { kind: "indicator", id: "ema_50" },
    };
    setDefinition((prev) => ({
      ...prev,
      [bucket]: {
        ...prev[bucket],
        [side]: [...prev[bucket][side], newRule],
      },
    }));
  };

  const updateRule = (
    side: "long" | "short",
    bucket: "entryRules" | "exitRules",
    id: string,
    patch: Partial<StrategyRuleCondition>
  ) => {
    setDefinition((prev) => ({
      ...prev,
      [bucket]: {
        ...prev[bucket],
        [side]: prev[bucket][side].map((r) => (r.id === id ? { ...r, ...patch } : r)),
      },
    }));
  };

  const removeRule = (side: "long" | "short", bucket: "entryRules" | "exitRules", id: string) => {
    setDefinition((prev) => ({
      ...prev,
      [bucket]: {
        ...prev[bucket],
        [side]: prev[bucket][side].filter((r) => r.id !== id),
      },
    }));
  };

  const saveStrategy = async (asNewVersion: boolean) => {
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      if (!userId) {
        setError("Sign in with Supabase to persist strategies and versions.");
        return;
      }

      if (asNewVersion && selectedId) {
        const res = await fetch(`/api/strategies/${selectedId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            description,
            definition,
            changeNote: changeNote.trim() || "Updated rules",
          }),
        });
        const json = (await res.json()) as { currentVersion?: number; error?: string };
        if (!res.ok) {
          setError(json.error || "Failed to save new version.");
          return;
        }
        setFeedback(`Saved version v${json.currentVersion}.`);
      } else {
        const res = await fetch("/api/strategies", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            description,
            definition,
            changeNote: changeNote.trim() || "Initial version",
          }),
        });
        const json = (await res.json()) as { strategy?: StrategyRecord; error?: string };
        if (!res.ok || !json.strategy) {
          setError(json.error || "Failed to create strategy.");
          return;
        }
        setSelectedId(json.strategy.id);
        setFeedback(`Created strategy "${json.strategy.name}" (v1).`);
      }
      await loadStrategies();
    } catch {
      setError("Network error saving strategy.");
    } finally {
      setSaving(false);
    }
  };

  const loadSelectedStrategy = (s: StrategyRecord) => {
    setSelectedId(s.id);
    setName(s.name);
    setDescription(s.description);
    const latest = s.versions?.[0];
    if (latest) {
      setDefinition(latest.definition);
      setChangeNote(`Updated from v${latest.versionNumber}`);
    }
    setFeedback(null);
    setError(null);
  };

  const renderRuleEditor = (
    title: string,
    side: "long" | "short",
    bucket: "entryRules" | "exitRules"
  ) => {
    const rules = definition[bucket][side];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#98a2b3]">{title}</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => addRule(side, bucket)}
          >
            <Plus className="h-3 w-3" /> Add Rule
          </Button>
        </div>
        {rules.length === 0 ? (
          <div className="text-[11px] text-[#667085] border border-dashed border-[#1f242e] rounded px-3 py-2">
            No conditions defined.
          </div>
        ) : (
          <div className="space-y-1.5">
            {rules.map((r) => (
              <div
                key={r.id}
                className="grid grid-cols-12 gap-1.5 items-center bg-[#0b0d11] p-2 rounded border border-[#1f242e]"
              >
                <div className="col-span-4">
                  <Select
                    value={r.left}
                    onChange={(e) =>
                      updateRule(side, bucket, r.id, {
                        left: e.target.value as IndicatorId,
                      })
                    }
                  >
                    {INDICATOR_IDS.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="col-span-3">
                  <Select
                    value={r.operator}
                    onChange={(e) =>
                      updateRule(side, bucket, r.id, {
                        operator: e.target.value as RuleOperator,
                      })
                    }
                  >
                    {OPERATORS.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="col-span-4 flex gap-1">
                  <Select
                    className="w-16 shrink-0"
                    value={r.right.kind}
                    onChange={(e) =>
                      updateRule(side, bucket, r.id, {
                        right:
                          e.target.value === "value"
                            ? { kind: "value", value: 50 }
                            : { kind: "indicator", id: "ema_50" },
                      })
                    }
                  >
                    <option value="indicator">Ind</option>
                    <option value="value">Num</option>
                  </Select>
                  {r.right.kind === "indicator" ? (
                    <Select
                      value={r.right.id}
                      onChange={(e) =>
                        updateRule(side, bucket, r.id, {
                          right: {
                            kind: "indicator",
                            id: e.target.value as IndicatorId,
                          },
                        })
                      }
                    >
                      {INDICATOR_IDS.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input
                      type="number"
                      step="any"
                      value={r.right.value}
                      onChange={(e) =>
                        updateRule(side, bucket, r.id, {
                          right: { kind: "value", value: Number(e.target.value) },
                        })
                      }
                    />
                  )}
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeRule(side, bucket, r.id)}
                    className="p-1 text-[#667085] hover:text-[#ef4444] cursor-pointer"
                    aria-label="Remove rule"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
      {/* Saved Strategies Sidebar */}
      <Panel className="xl:col-span-3">
        <PanelHeader
          title="Saved Strategies"
          subtitle="Immutable version history"
          right={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSelectedId(null);
                setName(EXAMPLE_RESEARCH_STRATEGY_NAME);
                setDefinition(createExampleStrategyDefinition());
                setChangeNote("Initial version");
              }}
            >
              <Plus className="h-3 w-3" /> New
            </Button>
          }
        />
        <div className="divide-y divide-[#1f242e]">
          {strategies.length === 0 ? (
            <EmptyState
              title={
                !status?.supabaseConfigured
                  ? "Database unconfigured"
                  : !userId
                    ? "Sign in required"
                    : "No saved strategies"
              }
              description="Configure and save deterministic rule-based strategies. Example preset loaded on the right is for research only."
            />
          ) : (
            strategies.map((s) => (
              <button
                key={s.id}
                onClick={() => loadSelectedStrategy(s)}
                className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                  selectedId === s.id ? "bg-[#14171d]" : "hover:bg-[#11141a]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#e8ecf1] truncate">
                    {s.name}
                  </span>
                  <Badge variant="accent">v{s.currentVersion}</Badge>
                </div>
                <div className="text-[10px] text-[#667085] mt-0.5">
                  Updated {formatUtcTimestamp(s.updatedAt)}
                </div>
              </button>
            ))
          )}
        </div>
      </Panel>

      {/* Builder Form */}
      <div className="xl:col-span-9 space-y-3">
        <Panel>
          <PanelHeader
            title="Strategy Builder"
            subtitle="Example presets are unvalidated research templates, not proven profitable strategies"
            right={
              <div className="flex items-center gap-1.5">
                {selectedId ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void saveStrategy(true)}
                    disabled={saving}
                  >
                    <Save className="h-3 w-3" /> Save New Version
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  onClick={() => void saveStrategy(false)}
                  disabled={saving}
                >
                  <Save className="h-3 w-3" /> Save Strategy
                </Button>
              </div>
            }
          />

          <div className="p-4 space-y-4">
            {error ? (
              <div className="rounded border border-[#ef4444]/30 bg-[#ef4444]/10 p-2.5 text-[11px] text-[#ef4444]">
                {error}
              </div>
            ) : null}
            {feedback ? (
              <div className="rounded border border-[#10b981]/30 bg-[#10b981]/10 p-2.5 text-[11px] text-[#10b981]">
                {feedback}
              </div>
            ) : null}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">Strategy Name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">Version Note</label>
                <Input value={changeNote} onChange={(e) => setChangeNote(e.target.value)} />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Description</label>
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-[#1f242e] pt-3">
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">Timeframe</label>
                <Select
                  value={definition.timeframe}
                  onChange={(e) =>
                    setDefinition((p) => ({ ...p, timeframe: e.target.value as Timeframe }))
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
                <label className="block text-[11px] text-[#98a2b3] mb-1">Direction Mode</label>
                <Select
                  value={definition.directionMode}
                  onChange={(e) =>
                    setDefinition((p) => ({
                      ...p,
                      directionMode: e.target.value as StrategyDefinition["directionMode"],
                    }))
                  }
                >
                  <option value="both">Long &amp; Short</option>
                  <option value="long">Long Only</option>
                  <option value="short">Short Only</option>
                </Select>
              </div>
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">
                  Allowed Sessions (UTC)
                </label>
                <div className="flex gap-1.5 h-8 items-center">
                  {(["asian", "london", "new_york"] as TradingSession[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => toggleSession(s)}
                      className={`px-2 py-1 rounded text-[10px] uppercase border cursor-pointer ${
                        definition.allowedSessions.includes(s)
                          ? "border-[#3b82f6]/50 bg-[#3b82f6]/15 text-[#60a5fa]"
                          : "border-[#1f242e] bg-[#0b0d11] text-[#667085]"
                      }`}
                    >
                      {s.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Risk Configuration */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 border-t border-[#1f242e] pt-3">
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">SL Mode</label>
                <Select
                  value={definition.riskConfig.stopLossMode}
                  onChange={(e) =>
                    setDefinition((p) => ({
                      ...p,
                      riskConfig: {
                        ...p.riskConfig,
                        stopLossMode: e.target.value as StrategyDefinition["riskConfig"]["stopLossMode"],
                      },
                    }))
                  }
                >
                  <option value="atr_multiple">ATR Multiple</option>
                  <option value="pips">Fixed Pips</option>
                  <option value="percent">Percent</option>
                </Select>
              </div>
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">SL Value</label>
                <Input
                  type="number"
                  step="any"
                  value={definition.riskConfig.stopLossValue}
                  onChange={(e) =>
                    setDefinition((p) => ({
                      ...p,
                      riskConfig: {
                        ...p.riskConfig,
                        stopLossValue: Number(e.target.value),
                      },
                    }))
                  }
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">TP Mode</label>
                <Select
                  value={definition.riskConfig.takeProfitMode}
                  onChange={(e) =>
                    setDefinition((p) => ({
                      ...p,
                      riskConfig: {
                        ...p.riskConfig,
                        takeProfitMode: e.target.value as StrategyDefinition["riskConfig"]["takeProfitMode"],
                      },
                    }))
                  }
                >
                  <option value="risk_reward">Risk/Reward</option>
                  <option value="atr_multiple">ATR Multiple</option>
                  <option value="pips">Fixed Pips</option>
                </Select>
              </div>
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">TP Value</label>
                <Input
                  type="number"
                  step="any"
                  value={definition.riskConfig.takeProfitValue}
                  onChange={(e) =>
                    setDefinition((p) => ({
                      ...p,
                      riskConfig: {
                        ...p.riskConfig,
                        takeProfitValue: Number(e.target.value),
                      },
                    }))
                  }
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">Risk / Trade %</label>
                <Input
                  type="number"
                  step="0.1"
                  value={definition.riskConfig.riskPerTradePct}
                  onChange={(e) =>
                    setDefinition((p) => ({
                      ...p,
                      riskConfig: {
                        ...p.riskConfig,
                        riskPerTradePct: Number(e.target.value),
                      },
                    }))
                  }
                />
              </div>
            </div>

            {/* Entry & Exit Rules */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 border-t border-[#1f242e] pt-3">
              {renderRuleEditor("Long Entry Conditions (ALL must match)", "long", "entryRules")}
              {renderRuleEditor("Short Entry Conditions (ALL must match)", "short", "entryRules")}
              {renderRuleEditor("Long Exit Conditions", "long", "exitRules")}
              {renderRuleEditor("Short Exit Conditions", "short", "exitRules")}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
