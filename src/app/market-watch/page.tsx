"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Badge,
  Button,
  FreshnessBadge,
  Panel,
  PanelHeader,
} from "@/components/ui/primitives";
import {
  INSTRUMENT_SPECS,
  PROVIDER_LABELS,
  formatInstrumentPrice,
} from "@/lib/constants/instruments";
import { formatUtcTimestamp } from "@/lib/utils";
import {
  SUPPORTED_INSTRUMENTS,
  type InstrumentSymbol,
  type MarketQuote,
} from "@/types/market";

export default function MarketWatchPage() {
  const {
    watchlist,
    addToWatchlist,
    removeFromWatchlist,
    setSymbol,
    watchlistSource,
    status,
  } = useTerminal();

  const [quotes, setQuotes] = React.useState<Record<string, MarketQuote | null>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [loading, setLoading] = React.useState(false);

  const availableToAdd = SUPPORTED_INSTRUMENTS.filter((s) => !watchlist.includes(s));

  const fetchQuotes = React.useCallback(async () => {
    if (watchlist.length === 0) return;
    setLoading(true);
    const nextQuotes: Record<string, MarketQuote | null> = {};
    const nextErrors: Record<string, string> = {};

    await Promise.all(
      watchlist.map(async (inst) => {
        try {
          const res = await fetch(
            `/api/market-data/quote?symbol=${encodeURIComponent(inst)}`,
            { cache: "no-store" }
          );
          if (!res.ok) {
            const err = (await res.json()) as { error?: string };
            nextQuotes[inst] = null;
            nextErrors[inst] = err.error || "Unavailable";
            return;
          }
          const data = (await res.json()) as { quote: MarketQuote };
          nextQuotes[inst] = data.quote;
        } catch {
          nextQuotes[inst] = null;
          nextErrors[inst] = "Network error";
        }
      })
    );

    setQuotes(nextQuotes);
    setErrors(nextErrors);
    setLoading(false);
  }, [watchlist]);

  React.useEffect(() => {
    if (status?.marketDataConfigured) {
      void fetchQuotes();
    }
  }, [status?.marketDataConfigured, fetchQuotes]);

  return (
    <div className="space-y-3">
      <Panel>
        <PanelHeader
          title="Market Watch"
          subtitle={`Supported instruments (Forex majors & XAU/USD) • Storage: ${
            watchlistSource === "supabase" ? "Supabase account" : "Local browser preference"
          }`}
          right={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void fetchQuotes()}
              disabled={loading || watchlist.length === 0}
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              Refresh Quotes
            </Button>
          }
        />

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px] border-b border-[#1f242e]">
              <tr>
                <th className="text-left px-3.5 py-2.5 font-medium">Instrument</th>
                <th className="text-left px-3.5 py-2.5 font-medium">Class</th>
                <th className="text-right px-3.5 py-2.5 font-medium">Price</th>
                <th className="text-right px-3.5 py-2.5 font-medium">Bid / Ask</th>
                <th className="text-left px-3.5 py-2.5 font-medium">Status</th>
                <th className="text-left px-3.5 py-2.5 font-medium">Provider</th>
                <th className="text-left px-3.5 py-2.5 font-medium">Updated (UTC)</th>
                <th className="text-right px-3.5 py-2.5 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f242e]">
              {watchlist.map((inst) => {
                const spec = INSTRUMENT_SPECS[inst];
                const q = quotes[inst];
                const err = errors[inst];
                return (
                  <tr key={inst} className="hover:bg-[#14171d] transition-colors">
                    <td className="px-3.5 py-2.5">
                      <div className="font-mono font-semibold text-[#e8ecf1]">{inst}</div>
                      <div className="text-[10px] text-[#667085]">{spec.description}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <Badge variant={spec.assetClass === "metal" ? "warn" : "neutral"}>
                        {spec.assetClass === "metal" ? "Gold Spot" : "Forex"}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#e8ecf1]">
                      {q ? formatInstrumentPrice(q.price, inst) : "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-[11px] tabular-nums text-[#98a2b3]">
                      {q && q.bid !== null && q.ask !== null
                        ? `${formatInstrumentPrice(q.bid, inst)} / ${formatInstrumentPrice(q.ask, inst)}`
                        : "—"}
                    </td>
                    <td className="px-3.5 py-2.5">
                      {q ? (
                        <FreshnessBadge freshness={q.freshness} />
                      ) : (
                        <span
                          className="text-[10px] text-[#fbbf24]"
                          title={err ?? "No market data provider configured"}
                        >
                          {status?.marketDataConfigured
                            ? err ? "Error" : "Idle"
                            : "Unconfigured"}
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-[11px] text-[#98a2b3]">
                      {q ? PROVIDER_LABELS[q.provider] ?? q.provider : "—"}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[10px] text-[#667085]">
                      {q ? formatUtcTimestamp(q.timestamp) : "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSymbol(inst)}
                          asChild
                        >
                          <Link href="/chart-analysis">Chart</Link>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void removeFromWatchlist(inst)}
                          aria-label={`Remove ${inst}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[#ef4444]" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Add Instrument Panel */}
      <Panel>
        <PanelHeader
          title="Add Instruments"
          subtitle="Select any removed supported pair to restore it to your watchlist"
        />
        <div className="p-3.5">
          {availableToAdd.length === 0 ? (
            <p className="text-xs text-[#667085]">
              All 8 supported instruments are currently in your watchlist.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {availableToAdd.map((inst: InstrumentSymbol) => (
                <Button
                  key={inst}
                  size="sm"
                  variant="secondary"
                  onClick={() => void addToWatchlist(inst)}
                >
                  <Plus className="h-3 w-3" />
                  {inst}
                </Button>
              ))}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
