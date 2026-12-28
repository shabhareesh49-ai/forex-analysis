"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EquityPoint, MonthlyReturn } from "@/types/backtest";

export function EquityCurveChart({ data }: { data: EquityPoint[] }) {
  const formatted = React.useMemo(
    () =>
      data.map((d) => ({
        ...d,
        label: d.time.slice(0, 10),
      })),
    [data]
  );

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={formatted} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#181c24" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "#667085" }}
            minTickGap={40}
            stroke="#1f242e"
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#667085" }}
            domain={["auto", "auto"]}
            width={62}
            stroke="#1f242e"
            tickFormatter={(v) => `$${Number(v).toLocaleString()}`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0e1014",
              borderColor: "#2d3442",
              fontSize: 11,
              color: "#e8ecf1",
            }}
            formatter={(value) => [`$${Number(value).toFixed(2)}`, "Equity"]}
          />
          <Area
            type="monotone"
            dataKey="equity"
            stroke="#3b82f6"
            strokeWidth={1.6}
            fill="url(#eqFill)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DrawdownChart({ data }: { data: EquityPoint[] }) {
  const formatted = React.useMemo(
    () =>
      data.map((d) => ({
        ...d,
        label: d.time.slice(0, 10),
        negDd: -Math.abs(d.drawdownPct),
      })),
    [data]
  );

  return (
    <div className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={formatted} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="ddFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#181c24" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "#667085" }}
            minTickGap={40}
            stroke="#1f242e"
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#667085" }}
            width={48}
            stroke="#1f242e"
            tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0e1014",
              borderColor: "#2d3442",
              fontSize: 11,
              color: "#e8ecf1",
            }}
            formatter={(value) => [`${Number(value).toFixed(2)}%`, "Drawdown"]}
          />
          <Area
            type="monotone"
            dataKey="negDd"
            stroke="#ef4444"
            strokeWidth={1.4}
            fill="url(#ddFill)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyReturnsChart({ data }: { data: MonthlyReturn[] }) {
  return (
    <div className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#181c24" strokeDasharray="3 3" />
          <XAxis
            dataKey="month"
            tick={{ fontSize: 10, fill: "#667085" }}
            stroke="#1f242e"
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#667085" }}
            width={56}
            stroke="#1f242e"
            tickFormatter={(v) => `$${Number(v).toFixed(0)}`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0e1014",
              borderColor: "#2d3442",
              fontSize: 11,
              color: "#e8ecf1",
            }}
            formatter={(value) => [`$${Number(value).toFixed(2)}`, "Net P&L"]}
          />
          <Bar dataKey="pnl" isAnimationActive={false}>
            {data.map((entry) => (
              <Cell
                key={entry.month}
                fill={entry.pnl >= 0 ? "#10b981" : "#ef4444"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
