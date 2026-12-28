export interface AiAssistantConfig {
  configured: boolean;
  provider: "gemini" | "openai" | null;
  model: string | null;
}

export function getAiAssistantConfig(): AiAssistantConfig {
  const preferred = process.env.AI_PROVIDER?.trim() || "gemini";
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const openaiKey = process.env.OPENAI_API_KEY?.trim() || "";

  if (preferred === "openai" && openaiKey) {
    return {
      configured: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    };
  }
  if (geminiKey) {
    return {
      configured: true,
      provider: "gemini",
      model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    };
  }
  if (openaiKey) {
    return {
      configured: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    };
  }
  return { configured: false, provider: null, model: null };
}

const SYSTEM_INSTRUCTION = [
  "You are a quantitative market research assistant inside a personal Forex and Gold analysis tool.",
  "You ONLY explain verified numerical market data, indicator readings, and backtest metrics supplied in the JSON payload.",
  "STRICT RULES:",
  "1. Never invent, extrapolate, or alter any price, candle, indicator reading, or backtest metric.",
  "2. Never predict future prices with certainty or give financial advice.",
  "3. Explicitly highlight conflicting signals, data limitations, small sample sizes, and risks.",
  "4. If a metric is null or unavailable, explicitly state that it is unavailable.",
  "5. Keep the response concise, structured, and analytical.",
].join("\n");

export async function generateGroundedAiAnalysis(payload: {
  mode: "market_summary" | "backtest_review";
  verifiedData: Record<string, unknown>;
  question?: string;
}): Promise<{ report: string; model: string; provider: string }> {
  const config = getAiAssistantConfig();
  if (!config.configured || !config.provider || !config.model) {
    throw new Error(
      "AI assistant is not configured. Set GEMINI_API_KEY or OPENAI_API_KEY in .env.local."
    );
  }

  const userPrompt = [
    `Analysis mode: ${payload.mode}`,
    payload.question ? `User question: ${payload.question}` : "",
    "Verified numerical data (do NOT invent values outside this JSON):",
    JSON.stringify(payload.verifiedData, null, 2),
  ]
    .filter(Boolean)
    .join("\n\n");

  if (config.provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY!.trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      config.model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 900 },
      }),
    });

    if (!res.ok) {
      let detail = "";
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        detail = errJson.error?.message ? ` — ${errJson.error.message}` : "";
      } catch {
        // ignore parse failure
      }
      throw new Error(
        `Gemini API request failed with HTTP ${res.status} (model: ${config.model})${detail}`
      );
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error("Gemini API returned an empty analysis response.");
    }
    return { report: text, model: config.model, provider: "gemini" };
  }

  // OpenAI compatible chat completions
  const apiKey = process.env.OPENAI_API_KEY!.trim();
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      max_tokens: 900,
      messages: [
        { role: "system", content: SYSTEM_INSTRUCTION },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    let detail = "";
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      detail = errJson.error?.message ? ` — ${errJson.error.message}` : "";
    } catch {
      // ignore parse failure
    }
    throw new Error(
      `OpenAI API request failed with HTTP ${res.status} (model: ${config.model})${detail}`
    );
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error("OpenAI API returned an empty analysis response.");
  }
  return { report: text, model: config.model, provider: "openai" };
}
