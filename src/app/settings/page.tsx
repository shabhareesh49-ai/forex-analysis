"use client";

import * as React from "react";
import { RefreshCw, Save, Send } from "lucide-react";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Badge,
  Button,
  Input,
  Panel,
  PanelHeader,
  Select,
} from "@/components/ui/primitives";
import {
  SUPPORTED_INSTRUMENTS,
  SUPPORTED_TIMEFRAMES,
  type InstrumentSymbol,
  type MarketDataProviderId,
  type Timeframe,
} from "@/types/market";

export default function SettingsPage() {
  const { status, refreshStatus, userId, userEmail, setSymbol, setTimeframe } =
    useTerminal();

  const [displayName, setDisplayName] = React.useState("");
  const [defaultInstrument, setDefaultInstrument] =
    React.useState<InstrumentSymbol>("EUR/USD");
  const [defaultTimeframe, setDefaultTimeframe] = React.useState<Timeframe>("1h");
  const [preferredProvider, setPreferredProvider] =
    React.useState<MarketDataProviderId>("twelve_data");
  const [riskPerTradePct, setRiskPerTradePct] = React.useState(1.0);
  const [accountBalance, setAccountBalance] = React.useState(10000);
  const [defaultStopLossPips, setDefaultStopLossPips] = React.useState(20);
  const [defaultTakeProfitRR, setDefaultTakeProfitRR] = React.useState(2.0);
  const [emailEnabled, setEmailEnabled] = React.useState(false);
  const [telegramEnabled, setTelegramEnabled] = React.useState(false);
  const [telegramChatId, setTelegramChatId] = React.useState("");
  const [includeAiSummary, setIncludeAiSummary] = React.useState(false);
  const [testingNotif, setTestingNotif] = React.useState(false);
  const [testResult, setTestResult] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!userId) return;
    fetch("/api/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            profile?: {
              displayName: string;
              defaultInstrument: InstrumentSymbol;
              defaultTimeframe: Timeframe;
              preferredProvider: MarketDataProviderId;
              riskSettings?: {
                accountBalance: number;
                riskPerTradePct: number;
                defaultStopLossPips: number;
                defaultTakeProfitRR: number;
              };
              notificationSettings?: {
                emailEnabled?: boolean;
                telegramEnabled?: boolean;
                telegramChatId?: string;
                includeAiSummary?: boolean;
              };
            } | null;
          } | null
        ) => {
          if (!d?.profile) return;
          setDisplayName(d.profile.displayName || "");
          setDefaultInstrument(d.profile.defaultInstrument);
          setDefaultTimeframe(d.profile.defaultTimeframe);
          setPreferredProvider(d.profile.preferredProvider);
          if (d.profile.riskSettings) {
            setAccountBalance(d.profile.riskSettings.accountBalance);
            setRiskPerTradePct(d.profile.riskSettings.riskPerTradePct);
            setDefaultStopLossPips(d.profile.riskSettings.defaultStopLossPips);
            setDefaultTakeProfitRR(d.profile.riskSettings.defaultTakeProfitRR);
          }
          if (d.profile.notificationSettings) {
            setEmailEnabled(Boolean(d.profile.notificationSettings.emailEnabled));
            setTelegramEnabled(Boolean(d.profile.notificationSettings.telegramEnabled));
            setTelegramChatId(d.profile.notificationSettings.telegramChatId || "");
            setIncludeAiSummary(Boolean(d.profile.notificationSettings.includeAiSummary));
          }
        }
      )
      .catch(() => {});
  }, [userId]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      setSymbol(defaultInstrument);
      setTimeframe(defaultTimeframe);
      if (!userId) {
        setNotice("Applied locally for this session. Sign in to save to Supabase.");
        return;
      }

      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          defaultInstrument,
          defaultTimeframe,
          preferredProvider,
          riskSettings: {
            accountBalance,
            riskPerTradePct,
            defaultStopLossPips,
            defaultTakeProfitRR,
            maxDailyRiskPct: 3.0,
            maxOpenPositions: 3,
          },
          notificationSettings: {
            emailEnabled,
            telegramEnabled,
            telegramChatId: telegramChatId.trim(),
            includeAiSummary,
          },
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save settings.");
        return;
      }
      setNotice("Preferences saved to your Supabase profile.");
    } finally {
      setSaving(false);
    }
  };

  const sendTestAlert = async () => {
    setTestingNotif(true);
    setTestResult(null);
    setError(null);
    try {
      const res = await fetch("/api/notifications/test", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        results?: { email?: string; telegram?: string };
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || `Test failed (HTTP ${res.status}).`);
        return;
      }
      const parts: string[] = [];
      if (json.results?.email) parts.push(`Email: ${json.results.email}`);
      if (json.results?.telegram) parts.push(`Telegram: ${json.results.telegram}`);
      setTestResult(parts.join(" • ") || "Test request completed.");
    } catch {
      setError("Unable to reach /api/notifications/test.");
    } finally {
      setTestingNotif(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* API & Infrastructure Status */}
      <Panel>
        <PanelHeader
          title="Connection Status"
          subtitle="Server-side environment checks — API keys are never exposed to the browser"
          right={
            <Button size="sm" variant="secondary" onClick={() => void refreshStatus()}>
              <RefreshCw className="h-3 w-3" /> Recheck
            </Button>
          }
        />
        <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded border border-[#1f242e] bg-[#0b0d11] p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#e8ecf1]">Supabase PostgreSQL</span>
              <Badge variant={status?.supabaseConfigured ? "bull" : "warn"}>
                {status?.supabaseConfigured ? "Configured" : "Missing"}
              </Badge>
            </div>
            <p className="text-[11px] text-[#667085]">
              Service role key:{" "}
              {status?.supabaseServiceRoleConfigured ? "Present (server)" : "Missing"}
            </p>
            <p className="text-[11px] text-[#667085]">
              Session: {userEmail ? userEmail : "Not signed in"}
            </p>
          </div>
          <div className="rounded border border-[#1f242e] bg-[#0b0d11] p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#e8ecf1]">Market Data Provider</span>
              <Badge variant={status?.marketDataConfigured ? "bull" : "warn"}>
                {status?.marketDataConfigured ? "Configured" : "Missing"}
              </Badge>
            </div>
            <p className="text-[11px] text-[#667085]">
              Active provider: <span className="font-mono">{status?.activeProvider ?? "—"}</span>
            </p>
          </div>
          <div className="rounded border border-[#1f242e] bg-[#0b0d11] p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#e8ecf1]">Optional AI Assistant</span>
              <Badge variant={status?.aiConfigured ? "accent" : "neutral"}>
                {status?.aiConfigured ? "Configured" : "Disabled"}
              </Badge>
            </div>
            <p className="text-[11px] text-[#667085]">
              Provider: {status?.aiProvider ?? "None"} ({status?.aiModel ?? "—"})
            </p>
          </div>
        </div>
      </Panel>

      {/* Market Data Provider Evaluation Matrix */}
      <Panel>
        <PanelHeader
          title="Market Data Providers"
          subtitle="Verified endpoints, rate limits, pricing, and personal use constraints"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px]">
              <tr>
                <th className="text-left px-3 py-2">Provider</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-left px-3 py-2">Rate Limits</th>
                <th className="text-left px-3 py-2">Historical Coverage</th>
                <th className="text-left px-3 py-2">Pricing / Tier</th>
                <th className="text-left px-3 py-2">Required Env Vars</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f242e]">
              {(status?.providers ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2.5 font-medium text-[#e8ecf1]">{p.label}</td>
                  <td className="px-3 py-2.5">
                    <Badge variant={p.configured ? "bull" : "warn"}>
                      {p.configured ? "Ready" : "Key Missing"}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5 text-[#98a2b3]">{p.rateLimitNote}</td>
                  <td className="px-3 py-2.5 text-[#98a2b3]">{p.historicalNote}</td>
                  <td className="px-3 py-2.5 text-[#98a2b3]">{p.pricingNote}</td>
                  <td className="px-3 py-2.5 font-mono text-[10px] text-[#667085]">
                    {p.requiredEnvVars.join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* User Preferences Form */}
      <Panel>
        <PanelHeader
          title="User & Risk Preferences"
          subtitle="Defaults apply across Dashboard, Chart Analysis, and position sizing"
        />
        <form onSubmit={saveSettings} className="p-4 space-y-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Display Name</label>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Optional label"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Default Instrument</label>
              <Select
                value={defaultInstrument}
                onChange={(e) =>
                  setDefaultInstrument(e.target.value as InstrumentSymbol)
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
              <label className="block text-[11px] text-[#98a2b3] mb-1">Default Timeframe</label>
              <Select
                value={defaultTimeframe}
                onChange={(e) => setDefaultTimeframe(e.target.value as Timeframe)}
              >
                {SUPPORTED_TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf.toUpperCase()}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Preferred Provider</label>
              <Select
                value={preferredProvider}
                onChange={(e) =>
                  setPreferredProvider(e.target.value as MarketDataProviderId)
                }
              >
                <option value="twelve_data">Twelve Data</option>
                <option value="oanda">OANDA v20</option>
                <option value="alpha_vantage">Alpha Vantage</option>
              </Select>
            </div>
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Account Balance ($)</label>
              <Input
                type="number"
                value={accountBalance}
                onChange={(e) => setAccountBalance(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Risk / Trade (%)</label>
              <Input
                type="number"
                step="0.1"
                value={riskPerTradePct}
                onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Default SL (pips)</label>
              <Input
                type="number"
                step="0.5"
                value={defaultStopLossPips}
                onChange={(e) => setDefaultStopLossPips(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Default TP (R:R)</label>
              <Input
                type="number"
                step="0.1"
                value={defaultTakeProfitRR}
                onChange={(e) => setDefaultTakeProfitRR(Number(e.target.value))}
              />
            </div>
          </div>

          {/* Alert Notifications (Private per-user Telegram & Email) */}
          <div className="border-t border-[#1f242e] pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#e8ecf1]">
                  Alert Notifications (Private to Your Rules)
                </h3>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  Receive closed-candle entry &amp; exit alerts only for your own active, backtest-verified alert rules.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant={status?.telegramConfigured ? "bull" : "warn"}>
                  Telegram {status?.telegramConfigured ? "Bot Ready" : "Server Key Missing"}
                </Badge>
                <Badge variant={status?.emailConfigured ? "bull" : "warn"}>
                  Email {status?.emailConfigured ? "Ready" : "Server Key Missing"}
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded border border-[#1f242e] bg-[#0b0d11] p-3 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="accent-[#3b82f6]"
                  />
                  <span className="font-medium text-[#e8ecf1]">
                    Send alerts to my email ({userEmail ?? "sign in required"})
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAiSummary}
                    onChange={(e) => setIncludeAiSummary(e.target.checked)}
                    className="accent-[#3b82f6]"
                  />
                  <span className="text-[#98a2b3]">
                    Include grounded AI chart summary (when AI key is configured)
                  </span>
                </label>
              </div>

              <div className="rounded border border-[#1f242e] bg-[#0b0d11] p-3 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={telegramEnabled}
                    onChange={(e) => setTelegramEnabled(e.target.checked)}
                    className="accent-[#3b82f6]"
                  />
                  <span className="font-medium text-[#e8ecf1]">Send alerts to my Telegram</span>
                </label>
                <div>
                  <label className="block text-[10px] text-[#667085] mb-1">
                    Your Telegram Chat ID (message your bot /start, then check @userinfobot)
                  </label>
                  <Input
                    value={telegramChatId}
                    onChange={(e) => setTelegramChatId(e.target.value)}
                    placeholder="e.g. 123456789"
                  />
                </div>
              </div>
            </div>

            {testResult ? (
              <div className="rounded border border-[#3b82f6]/30 bg-[#3b82f6]/10 p-2.5 text-[11px] text-[#93c5fd]">
                {testResult}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={saving}>
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : "Save Preferences"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void sendTestAlert()}
              disabled={testingNotif || !userId}
            >
              <Send className="h-3.5 w-3.5" />
              {testingNotif ? "Sending..." : "Send Test Alert"}
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
