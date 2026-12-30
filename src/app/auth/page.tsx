"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock } from "lucide-react";
import { useTerminal } from "@/components/providers/terminal-context";
import {
  Button,
  Input,
  Panel,
  PanelHeader,
} from "@/components/ui/primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AuthMode = "signin" | "signup" | "forgot" | "reset";

export default function AuthPage() {
  const router = useRouter();
  const { status, userEmail } = useTerminal();

  const [mode, setMode] = React.useState<AuthMode>("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Detect password-recovery redirect (?mode=reset) or Supabase PASSWORD_RECOVERY event
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "reset") {
      setMode("reset");
    } else if (params.get("error") === "auth_callback_failed") {
      setError("Authentication link expired or invalid. Try signing in or requesting a new link.");
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("reset");
        setError(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setMessage(null);
  };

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

    const cleanEmail = email.trim();

    try {
      if (mode === "signin") {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInErr) {
          setError(signInErr.message);
        } else {
          router.push("/");
          router.refresh();
        }
      } else if (mode === "signup") {
        const { error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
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
      } else if (mode === "forgot") {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
          cleanEmail,
          {
            redirectTo: `${window.location.origin}/auth/callback?next=/auth?mode=reset`,
          }
        );
        if (resetErr) {
          setError(resetErr.message);
        } else {
          setMessage(
            "Password reset email sent. Open the link in your inbox to set a new password."
          );
        }
      } else if (mode === "reset") {
        if (password !== confirmPassword) {
          setError("Passwords do not match.");
          return;
        }
        const { error: updateErr } = await supabase.auth.updateUser({
          password,
        });
        if (updateErr) {
          setError(updateErr.message);
        } else {
          setMessage("Password updated successfully. Redirecting to dashboard...");
          setPassword("");
          setConfirmPassword("");
          setTimeout(() => {
            router.push("/");
            router.refresh();
          }, 1200);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const titles: Record<AuthMode, string> = {
    signin: "Sign In",
    signup: "Create Account",
    forgot: "Reset Password",
    reset: "Set New Password",
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <Panel>
        <PanelHeader
          title={titles[mode]}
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

          {userEmail && mode !== "reset" ? (
            <div className="rounded border border-[#10b981]/30 bg-[#10b981]/10 p-3 text-xs text-[#10b981]">
              Currently signed in as <span className="font-mono">{userEmail}</span>.
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode !== "reset" ? (
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">Email</label>
                <Input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            ) : null}

            {mode !== "forgot" ? (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] text-[#98a2b3]">
                    {mode === "reset" ? "New Password" : "Password"}
                  </label>
                  {mode === "signin" ? (
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-[11px] text-[#60a5fa] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  ) : null}
                </div>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#e8ecf1] p-1 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            ) : null}

            {mode === "reset" ? (
              <div>
                <label className="block text-[11px] text-[#98a2b3] mb-1">
                  Confirm New Password
                </label>
                <Input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                />
              </div>
            ) : null}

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

            <Button
              type="submit"
              className="w-full"
              disabled={loading || !status?.supabaseConfigured}
            >
              <Lock className="h-3.5 w-3.5" />
              {loading
                ? "Processing..."
                : mode === "signin"
                  ? "Sign In"
                  : mode === "signup"
                    ? "Create Account"
                    : mode === "forgot"
                      ? "Send Reset Link"
                      : "Update Password"}
            </Button>
          </form>

          <div className="border-t border-[#1f242e] pt-3 text-center space-y-2">
            {mode === "signin" ? (
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className="text-xs text-[#60a5fa] hover:underline cursor-pointer"
              >
                Need an account? Sign up
              </button>
            ) : (
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="text-xs text-[#60a5fa] hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
