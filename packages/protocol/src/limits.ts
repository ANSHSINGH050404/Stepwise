/**
 * Public-beta platform limits. Enforced by the control plane.
 */
export const BETA_LIMITS = {
  /** Max projects per user. */
  maxProjectsPerUser: 3,
  /** Soft monthly run cap per environment (billing later). */
  maxRunsPerMonthPerEnv: 10_000,
  /** Max JSON payload size on trigger (bytes). */
  maxPayloadBytes: 256 * 1024,
  /** Max step output JSON size (bytes). */
  maxStepOutputBytes: 256 * 1024,
  /** Max run final output JSON size (bytes). */
  maxRunOutputBytes: 512 * 1024,
  /** Max concurrent running runs per environment (default). */
  defaultEnvConcurrency: 10,
  /** Hard cap for env concurrency setting. */
  maxEnvConcurrency: 50,
  /** Max active worker sessions per environment. */
  maxWorkersPerEnv: 10,
  /** Default lease duration while a worker executes a run (ms). */
  defaultLeaseMs: 60_000,
  /** Worker heartbeat interval expected by plane (ms). */
  workerHeartbeatIntervalMs: 15_000,
  /** Consider worker stale after this many ms without heartbeat. */
  workerStaleAfterMs: 45_000,
  /** Default wait-token TTL (ms). */
  defaultWaitTokenTtlMs: 7 * 24 * 60 * 60 * 1000,
  /** Intended run retention (days) — enforcement later. */
  runRetentionDays: 30,
  /** Max task id length. */
  maxTaskIdLength: 128,
  /** Max step id length. */
  maxStepIdLength: 128,
  /** Max idempotency key length. */
  maxIdempotencyKeyLength: 256,
} as const;

export type BetaLimits = typeof BETA_LIMITS;
