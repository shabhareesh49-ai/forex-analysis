import { formatInstrumentPrice, PROVIDER_LABELS } from "@/lib/constants/instruments";
import type { EvaluatedSignalCandidate } from "@/lib/alerts/engine";
import type { NotificationSettings } from "@/types/domain";
import type { InstrumentSymbol, Timeframe } from "@/types/market";

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
}

export function isEmailConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM_EMAIL?.trim()
  );
}

export function normalizeNotificationSettings(raw: unknown): NotificationSettings {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    emailEnabled: Boolean(obj.emailEnabled),
    telegramEnabled: Boolean(obj.telegramEnabled),
    telegramChatId: typeof obj.telegramChatId === "string" ? obj.telegramChatId.trim() : "",
    includeAiSummary: Boolean(obj.includeAiSummary),
  };
}

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatSignalHeadline(signal: EvaluatedSignalCandidate): string {
  if (signal.signalType === "invalidation") {
    return signal.direction === "long"
      ? "EXIT / CLOSE LONG CONDITION MET"
      : "EXIT / CLOSE SHORT CONDITION MET";
  }
  return signal.direction === "long"
    ? "BUY / LONG ENTRY CONDITION MET"
    : "SELL / SHORT ENTRY CONDITION MET";
}

export function formatAlertMessage(params: {
  alertName: string;
  symbol: InstrumentSymbol;
  timeframe: Timeframe;
  strategyVersionNumber: number;
  signal: EvaluatedSignalCandidate;
  aiSummary?: string | null;
}): { subject: string; text: string; html: string } {
  const { alertName, symbol, timeframe, strategyVersionNumber, signal, aiSummary } = params;
  const headline = formatSignalHeadline(signal);
  const providerLabel = PROVIDER_LABELS[signal.provider] ?? signal.provider;
  const entryStr = formatInstrumentPrice(signal.entryReference, symbol);
  const slStr = formatInstrumentPrice(signal.stopLoss, symbol);
  const tpStr = formatInstrumentPrice(signal.takeProfit, symbol);
  const rrStr = Number.isFinite(signal.riskReward) ? signal.riskReward.toFixed(2) : "—";

  const indLines = Object.entries(signal.indicatorValues)
    .filter(([, v]) => v !== null && Number.isFinite(v))
    .map(([k, v]) => `${k}: ${Number(v).toFixed(k.includes("rsi") || k.includes("adx") ? 2 : 5)}`);

  const subject = `[Research Alert] ${symbol} ${timeframe.toUpperCase()} — ${headline}`;

  const textParts = [
    `${headline}`,
    `Alert Rule: ${alertName}`,
    `Instrument: ${symbol} (${timeframe.toUpperCase()})`,
    `Closed Candle (UTC): ${signal.candleTimestamp}`,
    `Provider: ${providerLabel} | Strategy v${strategyVersionNumber}`,
    ``,
    `Entry Ref: ${entryStr}`,
    signal.signalType === "invalidation"
      ? `Reference SL/TP: ${slStr} / ${tpStr}`
      : `Stop Loss: ${slStr}\nTake Profit: ${tpStr}\nRisk/Reward: 1:${rrStr}`,
    ``,
    `Trigger: ${signal.reason}`,
  ];

  if (indLines.length > 0) {
    textParts.push(``, `Indicators (verified):`, indLines.join(" | "));
  }
  if (aiSummary) {
    textParts.push(``, `AI Chart Summary (grounded in data above):`, aiSummary);
  }
  textParts.push(
    ``,
    `Note: Strategy-generated research alert based on closed genuine candles. Not financial advice, not a guaranteed prediction, and no broker order is placed.`
  );

  const html = [
    `<div style="font-family:ui-sans-serif,system-ui,sans-serif;background:#0b0d11;color:#e8ecf1;padding:20px;border-radius:8px;border:1px solid #1f242e;max-width:600px;">`,
    `<div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#98a2b3;">Closed-Candle Strategy Research Alert</div>`,
    `<h2 style="margin:6px 0 12px;font-size:17px;color:${signal.signalType === "invalidation" ? "#fbbf24" : signal.direction === "long" ? "#10b981" : "#ef4444"};">${escapeHtml(headline)}</h2>`,
    `<table style="width:100%;border-collapse:collapse;font-size:13px;font-family:ui-monospace,monospace;">`,
    `<tr><td style="padding:4px 0;color:#98a2b3;">Rule</td><td style="padding:4px 0;text-align:right;">${escapeHtml(alertName)}</td></tr>`,
    `<tr><td style="padding:4px 0;color:#98a2b3;">Instrument</td><td style="padding:4px 0;text-align:right;">${escapeHtml(symbol)} • ${escapeHtml(timeframe.toUpperCase())}</td></tr>`,
    `<tr><td style="padding:4px 0;color:#98a2b3;">Closed Candle (UTC)</td><td style="padding:4px 0;text-align:right;">${escapeHtml(signal.candleTimestamp)}</td></tr>`,
    `<tr><td style="padding:4px 0;color:#98a2b3;">Entry Ref</td><td style="padding:4px 0;text-align:right;">${escapeHtml(entryStr)}</td></tr>`,
    `<tr><td style="padding:4px 0;color:#98a2b3;">Stop Loss</td><td style="padding:4px 0;text-align:right;">${escapeHtml(slStr)}</td></tr>`,
    `<tr><td style="padding:4px 0;color:#98a2b3;">Take Profit</td><td style="padding:4px 0;text-align:right;">${escapeHtml(tpStr)}</td></tr>`,
    `<tr><td style="padding:4px 0;color:#98a2b3;">Risk/Reward</td><td style="padding:4px 0;text-align:right;">1:${escapeHtml(rrStr)}</td></tr>`,
    `<tr><td style="padding:4px 0;color:#98a2b3;">Provider</td><td style="padding:4px 0;text-align:right;">${escapeHtml(providerLabel)} (v${strategyVersionNumber})</td></tr>`,
    `</table>`,
    `<div style="margin-top:14px;padding:10px;background:#14171d;border:1px solid #2d3442;border-radius:6px;font-size:12px;"><strong>Trigger:</strong> ${escapeHtml(signal.reason)}</div>`,
    indLines.length > 0
      ? `<div style="margin-top:10px;font-size:11px;font-family:ui-monospace,monospace;color:#98a2b3;">${escapeHtml(indLines.join(" | "))}</div>`
      : "",
    aiSummary
      ? `<div style="margin-top:14px;padding:10px;background:#0e1014;border-left:3px solid #3b82f6;font-size:12px;white-space:pre-wrap;line-height:1.5;"><strong>AI Chart Summary:</strong>\n${escapeHtml(aiSummary)}</div>`
      : "",
    `<p style="margin-top:16px;font-size:11px;color:#667085;">Research alert based on your configured strategy using closed genuine candles. Not financial advice, not a guaranteed prediction, and no automated broker order is placed.</p>`,
    `</div>`,
  ]
    .filter(Boolean)
    .join("");

  return { subject, text: textParts.join("\n"), html };
}

export async function sendTelegramMessage(
  chatId: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return { ok: false, error: "TELEGRAM_BOT_TOKEN not configured" };
  const cleanChatId = chatId.trim();
  if (!cleanChatId) return { ok: false, error: "User Telegram Chat ID is empty" };

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: cleanChatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { description?: string };
      return {
        ok: false,
        error: `Telegram HTTP ${res.status}${errBody.description ? `: ${errBody.description}` : ""}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Telegram delivery error",
    };
  }
}

export async function sendEmailMessage(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) {
    return { ok: false, error: "RESEND_API_KEY or RESEND_FROM_EMAIL not configured" };
  }
  if (!params.to.trim()) {
    return { ok: false, error: "Recipient email is empty" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to.trim()],
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      return {
        ok: false,
        error: `Email HTTP ${res.status}${errBody.message ? `: ${errBody.message}` : ""}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Email delivery error",
    };
  }
}

export async function deliverAlertNotification(params: {
  userEmail: string | null;
  settings: NotificationSettings;
  message: { subject: string; text: string; html: string };
}): Promise<{
  emailSent: boolean;
  telegramSent: boolean;
  errors: string[];
}> {
  let emailSent = false;
  let telegramSent = false;
  const errors: string[] = [];

  if (params.settings.emailEnabled && params.userEmail) {
    if (!isEmailConfigured()) {
      errors.push("Email skipped: RESEND_API_KEY / RESEND_FROM_EMAIL not set.");
    } else {
      const res = await sendEmailMessage({
        to: params.userEmail,
        subject: params.message.subject,
        text: params.message.text,
        html: params.message.html,
      });
      if (res.ok) emailSent = true;
      else if (res.error) errors.push(res.error);
    }
  }

  if (params.settings.telegramEnabled && params.settings.telegramChatId) {
    if (!isTelegramConfigured()) {
      errors.push("Telegram skipped: TELEGRAM_BOT_TOKEN not set.");
    } else {
      const res = await sendTelegramMessage(
        params.settings.telegramChatId,
        params.message.text
      );
      if (res.ok) telegramSent = true;
      else if (res.error) errors.push(res.error);
    }
  }

  return { emailSent, telegramSent, errors };
}
