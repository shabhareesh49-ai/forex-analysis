"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";
import type { DataFreshness } from "@/types/market";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3b82f6] disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[#3b82f6] text-white hover:bg-[#2563eb]",
        secondary:
          "bg-[#14171d] text-[#e8ecf1] border border-[#2d3442] hover:bg-[#1a1e26]",
        ghost: "text-[#98a2b3] hover:text-[#e8ecf1] hover:bg-[#14171d]",
        outline:
          "border border-[#2d3442] bg-transparent text-[#e8ecf1] hover:bg-[#14171d]",
        bull: "bg-[#10b981]/15 text-[#10b981] border border-[#10b981]/30 hover:bg-[#10b981]/25",
        bear: "bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/30 hover:bg-[#ef4444]/25",
      },
      size: {
        default: "h-8 px-3",
        sm: "h-7 px-2.5 text-[11px]",
        lg: "h-9 px-4 text-sm",
        icon: "h-8 w-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export function Panel({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-md border border-[#1f242e] bg-[#0e1014] overflow-hidden",
        className
      )}
      {...props}
    />
  );
}

export function PanelHeader({
  title,
  subtitle,
  right,
  className,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-b border-[#1f242e] px-3.5 py-2.5 bg-[#0b0d11]",
        className
      )}
    >
      <div className="min-w-0">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#e8ecf1] truncate">
          {title}
        </h2>
        {subtitle ? (
          <p className="text-[11px] text-[#667085] mt-0.5 truncate">{subtitle}</p>
        ) : null}
      </div>
      {right ? <div className="flex items-center gap-2 shrink-0">{right}</div> : null}
    </div>
  );
}

export function Badge({
  children,
  variant = "neutral",
  className,
}: {
  children: React.ReactNode;
  variant?: "neutral" | "bull" | "bear" | "accent" | "warn";
  className?: string;
}) {
  const styles = {
    neutral: "bg-[#1a1e26] text-[#98a2b3] border-[#2d3442]",
    bull: "bg-[#10b981]/10 text-[#10b981] border-[#10b981]/30",
    bear: "bg-[#ef4444]/10 text-[#ef4444] border-[#ef4444]/30",
    accent: "bg-[#3b82f6]/10 text-[#60a5fa] border-[#3b82f6]/30",
    warn: "bg-[#f59e0b]/10 text-[#fbbf24] border-[#f59e0b]/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide whitespace-nowrap",
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function FreshnessBadge({
  freshness,
  unavailable,
}: {
  freshness?: DataFreshness | null;
  unavailable?: boolean;
}) {
  if (unavailable || !freshness) {
    return <Badge variant="warn">Unavailable</Badge>;
  }
  const map: Record<DataFreshness, { label: string; variant: "bull" | "warn" | "accent" | "neutral" }> = {
    realtime: { label: "Real-Time", variant: "bull" },
    delayed: { label: "Delayed", variant: "warn" },
    historical: { label: "Historical", variant: "accent" },
    cached: { label: "Cached", variant: "neutral" },
  };
  const info = map[freshness];
  return <Badge variant={info.variant}>{info.label}</Badge>;
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-8 w-full rounded border border-[#2d3442] bg-[#0a0c10] px-2.5 text-xs text-[#e8ecf1] placeholder:text-[#667085] focus:border-[#3b82f6] focus:outline-none tabular-nums",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-8 w-full rounded border border-[#2d3442] bg-[#0a0c10] px-2 text-xs text-[#e8ecf1] focus:border-[#3b82f6] focus:outline-none",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full rounded border border-[#2d3442] bg-[#0a0c10] p-2.5 text-xs text-[#e8ecf1] placeholder:text-[#667085] focus:border-[#3b82f6] focus:outline-none",
        className
      )}
      {...props}
    />
  );
}

export function StatCell({
  label,
  value,
  subvalue,
  tone = "neutral",
}: {
  label: string;
  value: string;
  subvalue?: string;
  tone?: "neutral" | "bull" | "bear" | "accent" | "warn";
}) {
  const toneClass = {
    neutral: "text-[#e8ecf1]",
    bull: "text-[#10b981]",
    bear: "text-[#ef4444]",
    accent: "text-[#60a5fa]",
    warn: "text-[#fbbf24]",
  }[tone];

  return (
    <div className="px-3 py-2.5 bg-[#0e1014]">
      <div className="text-[10px] uppercase tracking-wider text-[#667085] font-medium">
        {label}
      </div>
      <div className={cn("mt-1 font-mono text-sm font-semibold tabular-nums", toneClass)}>
        {value}
      </div>
      {subvalue ? (
        <div className="mt-0.5 text-[10px] text-[#667085] truncate">{subvalue}</div>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center px-6 py-10 gap-2.5",
        className
      )}
    >
      {icon ? <div className="text-[#667085]">{icon}</div> : null}
      <div className="text-xs font-medium text-[#e8ecf1]">{title}</div>
      <p className="text-[11px] text-[#667085] max-w-md leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
