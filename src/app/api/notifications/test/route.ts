import { NextResponse } from "next/server";
import {
  isEmailConfigured,
  isTelegramConfigured,
  normalizeNotificationSettings,
  sendEmailMessage,
  sendTelegramMessage,
} from "@/lib/notifications";
import { getAuthenticatedUser } from "@/lib/supabase/server";

/**
 * Sends a clearly labeled TEST message strictly to the signed-in user's own
 * configured Email and/or Telegram Chat ID.
 */
export async function POST() {
  const { supabase, user, configured } = await getAuthenticatedUser();
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  if (!supabase || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("notification_settings")
    .eq("id", user.id)
    .maybeSingle();

  const settings = normalizeNotificationSettings(profile?.notification_settings);
  const results: { email?: string; telegram?: string } = {};
  const timestamp = new Date().toISOString();
  const text = [
    "TEST ALERT — Notification Check",
    `Account: ${user.email ?? "(unknown)"}`,
    `Sent (UTC): ${timestamp}`,
    "",
    "This confirms your alert delivery channel is connected. Real alerts only fire for your own active, backtest-verified alert rules on closed genuine candles.",
  ].join("\n");

  if (!settings.emailEnabled && !settings.telegramEnabled) {
    return NextResponse.json(
      { error: "Enable Email or Telegram alerts and click Save Preferences first." },
      { status: 400 }
    );
  }

  if (settings.emailEnabled) {
    if (!isEmailConfigured()) {
      results.email = "Not configured on server (set RESEND_API_KEY and RESEND_FROM_EMAIL).";
    } else if (!user.email) {
      results.email = "No email address on account.";
    } else {
      const res = await sendEmailMessage({
        to: user.email,
        subject: "[Test] Alert Notification Check",
        text,
        html: `<pre style="font-family:ui-monospace,monospace;background:#0b0d11;color:#e8ecf1;padding:16px;border-radius:6px;">${text}</pre>`,
      });
      results.email = res.ok ? "Sent" : `Failed: ${res.error}`;
    }
  }

  if (settings.telegramEnabled) {
    if (!isTelegramConfigured()) {
      results.telegram = "Not configured on server (set TELEGRAM_BOT_TOKEN).";
    } else if (!settings.telegramChatId) {
      results.telegram = "Missing Telegram Chat ID — save it in Settings first.";
    } else {
      const res = await sendTelegramMessage(settings.telegramChatId, text);
      results.telegram = res.ok ? "Sent" : `Failed: ${res.error}`;
    }
  }

  return NextResponse.json({ results, sentAt: timestamp });
}
