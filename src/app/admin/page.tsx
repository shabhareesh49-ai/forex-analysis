"use client";

import * as React from "react";
import { RefreshCw, Search, Shield, ShieldAlert } from "lucide-react";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Panel,
  PanelHeader,
  StatCell,
} from "@/components/ui/primitives";
import { formatUtcTimestamp } from "@/lib/utils";

interface AdminUserRow {
  id: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmedAt: string | null;
  isConfirmed: boolean;
  provider: string;
  counts: {
    strategies: number;
    backtests: number;
    journalEntries: number;
    alerts: number;
    analyses: number;
  };
}

interface AdminUsersResponse {
  summary: {
    totalUsers: number;
    confirmedUsers: number;
    activeLast7Days: number;
    totalBacktests: number;
  };
  users: AdminUserRow[];
  generatedAt: string;
}

export default function AdminPage() {
  const { userId } = useTerminal();

  const [data, setData] = React.useState<AdminUsersResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState("");

  const loadUsers = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as Partial<AdminUsersResponse> & {
        error?: string;
      };
      if (!res.ok) {
        setData(null);
        setError(json.error || `Access denied (HTTP ${res.status}).`);
        return;
      }
      setData(json as AdminUsersResponse);
    } catch {
      setError("Unable to reach /api/admin/users.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (userId) {
      void loadUsers();
    } else {
      setData(null);
      setError("Sign in with the configured admin account to view registered users.");
    }
  }, [userId, loadUsers]);

  const filteredUsers = React.useMemo(() => {
    if (!data) return [];
    const q = filter.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter((u) => u.email.toLowerCase().includes(q));
  }, [data, filter]);

  return (
    <div className="space-y-3">
      {/* Privacy note */}
      <div className="rounded-md border border-[#3b82f6]/30 bg-[#3b82f6]/5 px-3.5 py-2 text-[11px] text-[#93c5fd] flex items-center gap-2">
        <Shield className="h-3.5 w-3.5 shrink-0" />
        <span>
          Admin-only view restricted server-side by <code className="font-mono">ADMIN_EMAIL</code>. Displays account status, sign-in timestamps, and aggregate record counts only — never other users&apos; private notes, strategies, or trades.
        </span>
      </div>

      {error ? (
        <Panel>
          <EmptyState
            icon={<ShieldAlert className="h-6 w-6 text-[#fbbf24]" />}
            title="Admin Access Restricted"
            description={error}
          />
        </Panel>
      ) : null}

      {data ? (
        <>
          <Panel>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1f242e]">
              <StatCell label="Total Users" value={String(data.summary.totalUsers)} />
              <StatCell
                label="Confirmed Emails"
                value={String(data.summary.confirmedUsers)}
                tone="bull"
              />
              <StatCell
                label="Active (Last 7 Days)"
                value={String(data.summary.activeLast7Days)}
                tone="accent"
              />
              <StatCell
                label="Total Backtests"
                value={String(data.summary.totalBacktests)}
              />
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Registered Users & Activity"
              subtitle={`Last refreshed: ${formatUtcTimestamp(data.generatedAt)}`}
              right={
                <div className="flex items-center gap-2">
                  <div className="relative w-44">
                    <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[#667085]" />
                    <Input
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                      placeholder="Filter email..."
                      className="h-7 pl-7 text-[11px]"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void loadUsers()}
                    disabled={loading}
                  >
                    <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
                    Refresh
                  </Button>
                </div>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-[#0b0d11] text-[#667085] uppercase text-[10px] border-b border-[#1f242e]">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">Email</th>
                    <th className="text-left px-3 py-2 font-medium">Status</th>
                    <th className="text-left px-3 py-2 font-medium">Last Sign In (UTC)</th>
                    <th className="text-left px-3 py-2 font-medium">Signed Up (UTC)</th>
                    <th className="text-right px-3 py-2 font-medium">Strategies</th>
                    <th className="text-right px-3 py-2 font-medium">Backtests</th>
                    <th className="text-right px-3 py-2 font-medium">Journal</th>
                    <th className="text-right px-3 py-2 font-medium">Alerts</th>
                    <th className="text-right px-3 py-2 font-medium">Analyses</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f242e] font-mono tabular-nums">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-3 py-6 text-center text-[#667085] font-sans">
                        No matching users found.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#14171d]">
                        <td className="px-3 py-2 font-sans text-[#e8ecf1]">{u.email}</td>
                        <td className="px-3 py-2">
                          <Badge variant={u.isConfirmed ? "bull" : "warn"}>
                            {u.isConfirmed ? "Confirmed" : "Pending"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-[#98a2b3]">
                          {formatUtcTimestamp(u.lastSignInAt)}
                        </td>
                        <td className="px-3 py-2 text-[#667085]">
                          {formatUtcTimestamp(u.createdAt)}
                        </td>
                        <td className="px-3 py-2 text-right">{u.counts.strategies}</td>
                        <td className="px-3 py-2 text-right">{u.counts.backtests}</td>
                        <td className="px-3 py-2 text-right">{u.counts.journalEntries}</td>
                        <td className="px-3 py-2 text-right">{u.counts.alerts}</td>
                        <td className="px-3 py-2 text-right">{u.counts.analyses}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      ) : null}
    </div>
  );
}
