"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Button,
  Input,
  Panel,
  PanelHeader,
} from "@/components/ui/primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function AuthPage() {
  const router = useRouter();
  const { status, userEmail } = useTerminal();

  const [mode, setMode] = React.useState<"signin" | "signup">("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError(
        "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local."
      );
      setLoading(false);
      return;
    }

    try {
      if (mode === "signin") {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) {
          setError(signInErr.message);
        } else {
          router.push("/");
          router.refresh();
        }
      } else {
        const { error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (signUpErr) {
          setError(signUpErr.message);
        } else {
          setMessage(
            "Account created. Check your email for the confirmation link if email verification is enabled."
          );
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <Panel>
        <PanelHeader
          title={mode === "signin" ? "Sign In" : "Create Account"}
          subtitle="Supabase Authentication with private Row Level Security"
        />
        <div className="p-4 space-y-4">
          {!status?.supabaseConfigured ? (
            <div className="rounded border border-[#f59e0b]/30 bg-[#f59e0b]/5 p-3 text-[11px] text-[#fbbf24] leading-relaxed">
              Supabase environment variables are missing. Set{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>, and{" "}
              <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> in{" "}
              <code className="font-mono">.env.local</code>, then apply{" "}
              <code className="font-mono">supabase/migrations/0001_initial_schema.sql</code>.
            </div>
          ) : null}

          {userEmail ? (
            <div className="rounded border border-[#10b981]/30 bg-[#10b981]/10 p-3 text-xs text-[#10b981]">
              Currently signed in as <span className="font-mono">{userEmail}</span>.
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Email</label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#98a2b3] mb-1">Password</label>
              <Input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
              />
            </div>

            {error ? (
              <div className="rounded border border-[#ef4444]/30 bg-[#ef4444]/10 p-2.5 text-[11px] text-[#ef4444]">
                {error}
              </div>
            ) : null}
            {message ? (
              <div className="rounded border border-[#10b981]/30 bg-[#10b981]/10 p-2.5 text-[11px] text-[#10b981]">
                {message}
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={loading || !status?.supabaseConfigured}>
              <Lock className="h-3.5 w-3.5" />
              {loading
                ? "Processing..."
                : mode === "signin"
                  ? "Sign In"
                  : "Create Account"}
            </Button>
          </form>

          <div className="border-t border-[#1f242e] pt-3 text-center">
            <button
              type="button"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setError(null);
                setMessage(null);
              }}
              className="text-xs text-[#60a5fa] hover:underline cursor-pointer"
            >
              {mode === "signin"
                ? "Need an account? Sign up"
                : "Already have an account? Sign in"}
            </button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
