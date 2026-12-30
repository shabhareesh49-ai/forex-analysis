"use client";

import * as React from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  SUPPORTED_INSTRUMENTS,
  type InstrumentSymbol,
  type MarketDataProviderId,
  type ProviderMetadata,
  type Timeframe,
} from "@/types/market";

export interface SystemStatusPayload {
  supabaseConfigured: boolean;
  supabaseServiceRoleConfigured: boolean;
  marketDataConfigured: boolean;
  activeProvider: MarketDataProviderId;
  activeProviderConfigured: boolean;
  configuredProviders: MarketDataProviderId[];
  providers: ProviderMetadata[];
  aiConfigured: boolean;
  aiProvider: string | null;
  aiModel: string | null;
  telegramConfigured?: boolean;
  emailConfigured?: boolean;
  isAdmin?: boolean;
  serverTimeUtc: string;
}

interface TerminalContextValue {
  symbol: InstrumentSymbol;
  setSymbol: (symbol: InstrumentSymbol) => void;
  timeframe: Timeframe;
  setTimeframe: (tf: Timeframe) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  status: SystemStatusPayload | null;
  refreshStatus: () => Promise<void>;
  userEmail: string | null;
  userId: string | null;
  watchlist: InstrumentSymbol[];
  addToWatchlist: (symbol: InstrumentSymbol) => Promise<void>;
  removeFromWatchlist: (symbol: InstrumentSymbol) => Promise<void>;
  watchlistSource: "supabase" | "local_preference";
  signOut: () => Promise<void>;
}

const TerminalContext = React.createContext<TerminalContextValue | null>(null);

const DEFAULT_WATCHLIST: InstrumentSymbol[] = [...SUPPORTED_INSTRUMENTS];

export function TerminalProvider({ children }: { children: React.ReactNode }) {
  const [symbol, setSymbol] = React.useState<InstrumentSymbol>("EUR/USD");
  const [timeframe, setTimeframe] = React.useState<Timeframe>("1h");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [status, setStatus] = React.useState<SystemStatusPayload | null>(null);
  const [userEmail, setUserEmail] = React.useState<string | null>(null);
  const [userId, setUserId] = React.useState<string | null>(null);
  const [watchlist, setWatchlist] = React.useState<InstrumentSymbol[]>(DEFAULT_WATCHLIST);
  const [watchlistSource, setWatchlistSource] = React.useState<"supabase" | "local_preference">(
    "local_preference"
  );

  const refreshStatus = React.useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as SystemStatusPayload;
        setStatus(data);
      }
    } catch {
      // Keep previous status
    }
  }, []);

  React.useEffect(() => {
    void refreshStatus();
  }, [refreshStatus, userId]);

  // Load Supabase session if configured
  React.useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    supabase.auth.getUser().then(({ data }) => {
      setUserEmail(data.user?.email ?? null);
      setUserId(data.user?.id ?? null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email ?? null);
      setUserId(session?.user?.id ?? null);
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  // Load watchlist from Supabase when signed in, else localStorage preference
  React.useEffect(() => {
    if (userId) {
      fetch("/api/watchlist", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { items?: Array<{ symbol: InstrumentSymbol }> } | null) => {
          if (data?.items && data.items.length > 0) {
            setWatchlist(data.items.map((i) => i.symbol));
            setWatchlistSource("supabase");
          } else {
            setWatchlist(DEFAULT_WATCHLIST);
            setWatchlistSource("supabase");
          }
        })
        .catch(() => {});
      // Load default instrument/timeframe from profile
      fetch("/api/profile", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            data: {
              profile?: { defaultInstrument?: InstrumentSymbol; defaultTimeframe?: Timeframe } | null;
            } | null
          ) => {
            if (data?.profile?.defaultInstrument) setSymbol(data.profile.defaultInstrument);
            if (data?.profile?.defaultTimeframe) setTimeframe(data.profile.defaultTimeframe);
          }
        )
        .catch(() => {});
    } else {
      setWatchlistSource("local_preference");
      try {
        const saved = localStorage.getItem("fx_terminal_watchlist");
        if (saved) {
          const parsed = JSON.parse(saved) as string[];
          const valid = parsed.filter((s): s is InstrumentSymbol =>
            (SUPPORTED_INSTRUMENTS as readonly string[]).includes(s)
          );
          if (valid.length > 0) setWatchlist(valid);
        }
      } catch {
        // ignore storage errors
      }
    }
  }, [userId]);

  const addToWatchlist = React.useCallback(
    async (target: InstrumentSymbol) => {
      setWatchlist((prev) => {
        const next = prev.includes(target) ? prev : [...prev, target];
        if (!userId) {
          try {
            localStorage.setItem("fx_terminal_watchlist", JSON.stringify(next));
          } catch {}
        }
        return next;
      });
      if (userId) {
        await fetch("/api/watchlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symbol: target }),
        });
      }
    },
    [userId]
  );

  const removeFromWatchlist = React.useCallback(
    async (target: InstrumentSymbol) => {
      setWatchlist((prev) => {
        const next = prev.filter((s) => s !== target);
        if (!userId) {
          try {
            localStorage.setItem("fx_terminal_watchlist", JSON.stringify(next));
          } catch {}
        }
        return next;
      });
      if (userId) {
        await fetch(`/api/watchlist?symbol=${encodeURIComponent(target)}`, {
          method: "DELETE",
        });
      }
    },
    [userId]
  );

  const signOut = React.useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUserEmail(null);
    setUserId(null);
  }, []);

  return (
    <TerminalContext.Provider
      value={{
        symbol,
        setSymbol,
        timeframe,
        setTimeframe,
        searchQuery,
        setSearchQuery,
        status,
        refreshStatus,
        userEmail,
        userId,
        watchlist,
        addToWatchlist,
        removeFromWatchlist,
        watchlistSource,
        signOut,
      }}
    >
      {children}
    </TerminalContext.Provider>
  );
}

export function useTerminal() {
  const ctx = React.useContext(TerminalContext);
  if (!ctx) throw new Error("useTerminal must be used inside TerminalProvider");
  return ctx;
}
