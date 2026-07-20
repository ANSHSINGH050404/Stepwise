import { prisma, type Environment } from "@stepwise/db";
import { BETA_LIMITS } from "@stepwise/protocol";
import { HttpError } from "./errors";

/** UTC start of the current calendar month. */
export function startOfUtcMonth(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Enforce per-environment monthly run cap (beta). */
export async function assertMonthlyRunQuota(environment: Environment) {
  const since = startOfUtcMonth();
  const count = await prisma.run.count({
    where: {
      environmentId: environment.id,
      createdAt: { gte: since },
    },
  });
  if (count >= BETA_LIMITS.maxRunsPerMonthPerEnv) {
    throw new HttpError(
      429,
      "run_limit",
      `Beta limit: max ${BETA_LIMITS.maxRunsPerMonthPerEnv} runs per environment per month`,
      {
        used: count,
        limit: BETA_LIMITS.maxRunsPerMonthPerEnv,
        periodStart: since.toISOString(),
      },
    );
  }
}

/** Clamp task concurrency to platform max. */
export function clampTaskConcurrency(
  limit: number | null | undefined,
): number | null {
  if (limit == null) return null;
  if (!Number.isFinite(limit) || limit < 1) {
    throw new HttpError(
      400,
      "invalid_concurrency",
      "concurrencyLimit must be a positive integer",
    );
  }
  return Math.min(Math.floor(limit), BETA_LIMITS.maxEnvConcurrency);
}

/** Cap wait-token timeout to the platform default TTL. */
export function clampWaitTokenTimeoutMs(timeoutMs?: number): number {
  if (timeoutMs == null) return BETA_LIMITS.defaultWaitTokenTtlMs;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1_000) {
    throw new HttpError(
      400,
      "invalid_timeout",
      "timeoutMs must be at least 1000",
    );
  }
  return Math.min(Math.floor(timeoutMs), BETA_LIMITS.defaultWaitTokenTtlMs);
}

/** Ensure env maxConcurrency stays within platform bounds. */
export function clampEnvConcurrency(value: number): number {
  const n = Math.floor(value);
  if (!Number.isFinite(n) || n < 1) {
    return BETA_LIMITS.defaultEnvConcurrency;
  }
  return Math.min(n, BETA_LIMITS.maxEnvConcurrency);
}
