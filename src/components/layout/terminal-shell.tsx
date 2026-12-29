"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BookText,
  CandlestickChart,
  FlaskConical,
  History,
  LayoutDashboard,
  List,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  User,
  X,
} from "lucide-react";
import { PROVIDER_LABELS, TIMEFRAME_LABELS } from "@/lib/constants/instruments";
import { cn } from "@/lib/utils";
import {
  SUPPORTED_INSTRUMENTS,
  SUPPORTED_TIMEFRAMES,
  type InstrumentSymbol,
} from "@/types/market";
import { useTerminal } from "@/components/providers/terminal-context";
import { Badge } from "@/components/ui/primitives";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/market-watch", label: "Market Watch", icon: List },
  { href: "/chart-analysis", label: "Chart Analysis", icon: CandlestickChart },
  { href: "/strategy-lab", label: "Strategy Lab", icon: FlaskConical },
  { href: "/backtesting", label: "Backtesting", icon: History },
  { href: "/trade-journal", label: "Trade Journal", icon: BookText },
  { href: "/alerts", label: "Alerts", icon: Bell },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function TerminalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    symbol,
    setSymbol,
    timeframe,
    setTimeframe,
    searchQuery,
    setSearchQuery,
    status,
    userEmail,
    signOut,
  } = useTerminal();

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchFocused, setSearchFocused] = React.useState(false);

  const filteredInstruments = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [...SUPPORTED_INSTRUMENTS];
    return SUPPORTED_INSTRUMENTS.filter((s) => s.toLowerCase().includes(q));
  }, [searchQuery]);

  const dataConnected = Boolean(status?.marketDataConfigured);
  const providerLabel = status?.activeProvider
    ? PROVIDER_LABELS[status.activeProvider] ?? status.activeProvider
    : "Unconfigured";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0b0d11] border-r border-[#1f242e]">
      <div className="flex h-12 items-center justify-between px-4 border-b border-[#1f242e]">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#98a2b3]">
          FX &amp; Gold Workspace
        </span>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-[#98a2b3] hover:text-[#e8ecf1] p-1"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 rounded px-3 py-2 text-xs font-medium transition-colors",
                active
                  ? "bg-[#14171d] text-[#e8ecf1] border border-[#2d3442]"
                  : "text-[#98a2b3] hover:bg-[#11141a] hover:text-[#e8ecf1] border border-transparent"
              )}
            >
              <Icon
                className={cn(
                  "h-3.5 w-3.5 shrink-0",
                  active ? "text-[#3b82f6]" : "text-[#667085]"
                )}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
        {status?.isAdmin ? (
          <Link
            href="/admin"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2.5 rounded px-3 py-2 text-xs font-medium transition-colors mt-2 border-t border-[#1f242e] pt-2.5",
              pathname.startsWith("/admin")
                ? "bg-[#14171d] text-[#e8ecf1] border border-[#2d3442]"
                : "text-[#98a2b3] hover:bg-[#11141a] hover:text-[#e8ecf1] border border-transparent"
            )}
          >
            <Shield
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                pathname.startsWith("/admin") ? "text-[#3b82f6]" : "text-[#667085]"
              )}
            />
            <span>Admin</span>
          </Link>
        ) : null}
      </nav>

      <div className="border-t border-[#1f242e] p-3 space-y-2 text-[10px]">
        <div className="flex items-center justify-between text-[#667085]">
          <span>Market Feed</span>
          <span className={dataConnected ? "text-[#10b981]" : "text-[#fbbf24]"}>
            {dataConnected ? providerLabel : "Not Configured"}
          </span>
        </div>
        <div className="flex items-center justify-between text-[#667085]">
          <span>Database</span>
          <span className={status?.supabaseConfigured ? "text-[#10b981]" : "text-[#fbbf24]"}>
            {status?.supabaseConfigured ? "Connected" : "Unconfigured"}
          </span>
        </div>
        <div className="pt-1 border-t border-[#1f242e] text-[10px] leading-snug text-[#667085]">
          Research workspace only. No automated broker execution or financial advice.
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[#07080a] text-[#e8ecf1]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-56 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 h-full">{sidebarContent}</aside>
        </div>
      ) : null}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-[#1f242e] bg-[#0b0d11]/95 backdrop-blur px-3 lg:px-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded p-1.5 text-[#98a2b3] hover:bg-[#14171d] hover:text-[#e8ecf1]"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Selected Instrument */}
            <div className="flex items-center gap-1.5">
              <select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value as InstrumentSymbol)}
                aria-label="Selected instrument"
                className="h-7 rounded border border-[#2d3442] bg-[#0e1014] px-2 font-mono text-xs font-semibold text-[#e8ecf1] focus:border-[#3b82f6] focus:outline-none"
              >
                {SUPPORTED_INSTRUMENTS.map((inst) => (
                  <option key={inst} value={inst}>
                    {inst}
                  </option>
                ))}
              </select>
            </div>

            {/* Market Data Status */}
            <div className="hidden sm:flex items-center gap-1.5">
              <Badge variant={dataConnected ? "accent" : "warn"}>
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    dataConnected ? "bg-[#3b82f6]" : "bg-[#f59e0b]"
                  )}
                />
                {dataConnected ? `${providerLabel} Ready` : "Feed Unconfigured"}
              </Badge>
            </div>

            {/* Timeframe Selector */}
            <div className="hidden md:flex items-center rounded border border-[#1f242e] bg-[#07080a] p-0.5 ml-1">
              {SUPPORTED_TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeframe(tf)}
                  className={cn(
                    "px-2 py-0.5 text-[10px] font-mono font-medium rounded transition-colors cursor-pointer",
                    timeframe === tf
                      ? "bg-[#1a1e26] text-[#e8ecf1]"
                      : "text-[#667085] hover:text-[#98a2b3]"
                  )}
                >
                  {TIMEFRAME_LABELS[tf]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Search */}
            <div className="relative hidden sm:block w-40 md:w-48">
              <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#667085]" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search pair..."
                className="h-7 w-full rounded border border-[#1f242e] bg-[#07080a] pl-7 pr-2 text-xs text-[#e8ecf1] placeholder:text-[#667085] focus:border-[#3b82f6] focus:outline-none"
              />
              {searchFocused ? (
                <div className="absolute right-0 top-8 z-40 w-48 rounded border border-[#2d3442] bg-[#0e1014] shadow-xl py-1">
                  {filteredInstruments.length === 0 ? (
                    <div className="px-3 py-2 text-[11px] text-[#667085]">
                      No matching instrument
                    </div>
                  ) : (
                    filteredInstruments.map((inst) => (
                      <button
                        key={inst}
                        onMouseDown={() => {
                          setSymbol(inst);
                          setSearchQuery("");
                        }}
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left font-mono text-xs text-[#e8ecf1] hover:bg-[#1a1e26] cursor-pointer"
                      >
                        <span>{inst}</span>
                        {inst === symbol ? (
                          <span className="text-[10px] text-[#3b82f6]">Active</span>
                        ) : null}
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>

            {/* User profile / Auth */}
            {userEmail ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/settings"
                  className="hidden md:flex items-center gap-1.5 rounded border border-[#1f242e] bg-[#0e1014] px-2 h-7 text-[11px] text-[#98a2b3] hover:text-[#e8ecf1]"
                >
                  <User className="h-3 w-3" />
                  <span className="max-w-[120px] truncate">{userEmail}</span>
                </Link>
                <button
                  onClick={() => void signOut()}
                  className="rounded border border-[#1f242e] bg-[#0e1014] p-1.5 text-[#98a2b3] hover:text-[#ef4444] cursor-pointer"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <Link
                href="/auth"
                className="flex items-center gap-1.5 rounded border border-[#2d3442] bg-[#14171d] px-2.5 h-7 text-[11px] font-medium text-[#e8ecf1] hover:bg-[#1a1e26]"
              >
                <User className="h-3 w-3 text-[#3b82f6]" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </header>

        {/* Page body */}
        <main className="flex-1 p-3 lg:p-4 max-w-[1800px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
