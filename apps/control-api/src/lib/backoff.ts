import { DEFAULT_RETRY, type RetryConfig } from "@stepwise/protocol";

export function normalizeRetry(retry?: RetryConfig | null): Required<RetryConfig> {
  return {
    maxAttempts: retry?.maxAttempts ?? DEFAULT_RETRY.maxAttempts,
    minTimeoutMs: retry?.minTimeoutMs ?? DEFAULT_RETRY.minTimeoutMs,
    maxTimeoutMs: retry?.maxTimeoutMs ?? DEFAULT_RETRY.maxTimeoutMs,
    factor: retry?.factor ?? DEFAULT_RETRY.factor,
  };
}

/** Exponential backoff for the next attempt number (1-based after increment). */
export function computeBackoffMs(
  retry: Required<RetryConfig>,
  /** Attempt that just failed (current attempt). */
  failedAttempt: number,
): number {
  const exp = Math.max(0, failedAttempt - 1);
  const raw = retry.minTimeoutMs * Math.pow(retry.factor, exp);
  return Math.min(retry.maxTimeoutMs, Math.floor(raw));
}

export function parseRetryConfig(json: unknown): Required<RetryConfig> {
  if (!json || typeof json !== "object") {
    return normalizeRetry(null);
  }
  const o = json as Record<string, unknown>;
  return normalizeRetry({
    maxAttempts:
      typeof o.maxAttempts === "number" ? o.maxAttempts : DEFAULT_RETRY.maxAttempts,
    minTimeoutMs:
      typeof o.minTimeoutMs === "number"
        ? o.minTimeoutMs
        : DEFAULT_RETRY.minTimeoutMs,
    maxTimeoutMs:
      typeof o.maxTimeoutMs === "number"
        ? o.maxTimeoutMs
        : DEFAULT_RETRY.maxTimeoutMs,
    factor: typeof o.factor === "number" ? o.factor : DEFAULT_RETRY.factor,
  });
}
