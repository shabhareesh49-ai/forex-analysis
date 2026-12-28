import type { MarketDataProviderId } from "@/types/market";
import { MarketDataError } from "./types";

interface FetchRetryOptions {
  provider: MarketDataProviderId;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchJsonWithRetry<T>(
  url: string,
  options: FetchRetryOptions
): Promise<{ data: T; headers: Headers }> {
  const { provider, headers, timeoutMs = 12000, maxRetries = 2 } = options;

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          ...headers,
        },
        signal: controller.signal,
        cache: "no-store",
      });

      clearTimeout(timer);

      if (response.status === 429) {
        const retryAfterRaw = response.headers.get("retry-after");
        const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
        if (attempt < maxRetries && Number.isFinite(retryAfterSec) && retryAfterSec <= 5) {
          await sleep(retryAfterSec * 1000);
          continue;
        }
        throw new MarketDataError(
          `Rate limit reached for ${provider}. Retry later or reduce request frequency.`,
          "RATE_LIMITED",
          provider,
          429,
          true
        );
      }

      if (response.status === 401 || response.status === 403) {
        throw new MarketDataError(
          `Authentication failed for ${provider} (HTTP ${response.status}). Check server API credentials.`,
          "UNAUTHORIZED",
          provider,
          401,
          false
        );
      }

      if (response.status >= 500) {
        if (attempt < maxRetries) {
          await sleep(400 * Math.pow(2, attempt));
          continue;
        }
        throw new MarketDataError(
          `${provider} returned server error HTTP ${response.status}.`,
          "PROVIDER_ERROR",
          provider,
          502,
          true
        );
      }

      if (!response.ok) {
        throw new MarketDataError(
          `${provider} request failed with HTTP ${response.status}.`,
          "PROVIDER_ERROR",
          provider,
          response.status >= 400 && response.status < 500 ? response.status : 502,
          false
        );
      }

      const data = (await response.json()) as T;
      return { data, headers: response.headers };
    } catch (error) {
      clearTimeout(timer);
      if (error instanceof MarketDataError) {
        if (error.retryable && attempt < maxRetries && error.code !== "RATE_LIMITED") {
          await sleep(400 * Math.pow(2, attempt));
          lastError = error;
          continue;
        }
        throw error;
      }

      lastError = error;
      if (attempt < maxRetries) {
        await sleep(400 * Math.pow(2, attempt));
        continue;
      }
    }
  }

  const message =
    lastError instanceof Error && lastError.name === "AbortError"
      ? `Request to ${provider} timed out.`
      : `Network error communicating with ${provider}.`;

  throw new MarketDataError(message, "NETWORK_ERROR", provider, 504, true);
}
