/** Environment name — always both per project. */
export type EnvironmentName = "dev" | "prod";

/** Run lifecycle (control plane source of truth). */
export type RunStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "waiting";

/** Step lifecycle inside a run. */
export type StepStatus = "pending" | "running" | "completed" | "failed";

/** Wait token lifecycle. */
export type WaitTokenStatus = "pending" | "completed" | "failed" | "expired";

/** Credential kind shown once on create/rotate. */
export type CredentialKind = "secret_key" | "worker_token";

/** Retry config stored on task registration. */
export interface RetryConfig {
  maxAttempts: number;
  /** Initial backoff in ms (exponential). */
  minTimeoutMs?: number;
  /** Max backoff in ms. */
  maxTimeoutMs?: number;
  factor?: number;
}

/** Default retry when task omits config. */
export const DEFAULT_RETRY: Required<RetryConfig> = {
  maxAttempts: 3,
  minTimeoutMs: 1_000,
  maxTimeoutMs: 60_000,
  factor: 2,
};

// ─── Auth / product shell ───────────────────────────────────────────

export interface PublicUser {
  id: string;
  email: string | null;
  name: string | null;
  githubId: string | null;
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}

/** Keys returned only on create/rotate — never stored plaintext. */
export interface EnvironmentKeysOnce {
  secretKey: string;
  workerToken: string;
}

export interface EnvironmentSummary {
  id: string;
  name: EnvironmentName;
  secretKeyPrefix: string;
  secretKeyLast4: string;
  workerTokenPrefix: string;
  workerTokenLast4: string;
  maxConcurrency: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectCreatedResponse {
  project: ProjectSummary;
  environments: Array<
    EnvironmentSummary & {
      keys: EnvironmentKeysOnce;
    }
  >;
}

export interface RotateKeysResponse {
  environment: EnvironmentSummary;
  keys: EnvironmentKeysOnce;
}

// ─── Tasks / runs ───────────────────────────────────────────────────

export interface TaskManifestEntry {
  id: string;
  retry?: RetryConfig;
  concurrencyLimit?: number;
}

export interface TriggerRunRequest {
  payload?: unknown;
  idempotencyKey?: string;
}

export interface TriggerRunResponse {
  run: RunSummary;
  /** True when an existing run was returned for the same idempotency key. */
  idempotentReplay: boolean;
}

export interface RunSummary {
  id: string;
  environmentId: string;
  taskId: string;
  status: RunStatus;
  attempt: number;
  payload: unknown;
  output: unknown | null;
  error: RunError | null;
  idempotencyKey: string | null;
  wakeAt: string | null;
  nextRetryAt: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface RunError {
  message: string;
  name?: string;
  nonRetryable?: boolean;
  stack?: string;
}

export interface StepSummary {
  id: string;
  runId: string;
  stepId: string;
  status: StepStatus;
  attempt: number;
  output: unknown | null;
  error: RunError | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface RunDetail extends RunSummary {
  steps: StepSummary[];
}

// ─── Worker protocol ────────────────────────────────────────────────

export interface WorkerRegisterRequest {
  workerId: string;
  version: string;
  tasks: TaskManifestEntry[];
}

export interface WorkerRegisterResponse {
  ok: true;
  environmentId: string;
  sessionId: string;
}

export interface WorkerHeartbeatRequest {
  workerId: string;
}

export interface WorkerHeartbeatResponse {
  ok: true;
}

export interface WorkerClaimRequest {
  workerId: string;
  /** How many runs to try to claim (capped server-side). */
  max?: number;
}

export interface ClaimedRun {
  runId: string;
  taskId: string;
  attempt: number;
  payload: unknown;
  /** ISO lease expiry. */
  lockedUntil: string;
}

export interface WorkerClaimResponse {
  runs: ClaimedRun[];
}

export interface StepCheckpointRequest {
  workerId: string;
  stepId: string;
}

export interface StepCheckpointResponse {
  /** If already completed, return cached output and skip local fn. */
  status: "completed" | "pending" | "running";
  output?: unknown;
}

export interface StepCompleteRequest {
  workerId: string;
  stepId: string;
  output: unknown;
}

export interface StepCompleteResponse {
  ok: true;
  stepId: string;
}

export interface StepSleepRequest {
  workerId: string;
  stepId: string;
  /** Duration string like "5s", "1m", "1h" or absolute ISO wake time via wakeAt. */
  duration?: string;
  wakeAt?: string;
}

export interface StepSleepResponse {
  suspended: true;
  wakeAt: string;
}

export interface StepWaitForTokenRequest {
  workerId: string;
  stepId: string;
  /** Optional TTL override (ms). */
  timeoutMs?: number;
}

export interface StepWaitForTokenResponse {
  suspended: true;
  token: string;
  expiresAt: string;
}

export interface RunCompleteRequest {
  workerId: string;
  /** Success path */
  output?: unknown;
  /** Failure path */
  error?: RunError;
}

export interface RunCompleteResponse {
  ok: true;
  status: RunStatus;
  /** When re-queued for retry. */
  nextRetryAt?: string | null;
}

export interface WaitTokenCompleteRequest {
  output?: unknown;
}

export interface WaitTokenFailRequest {
  error?: RunError;
}

export interface WaitTokenMutationResponse {
  ok: true;
  runId: string;
  status: RunStatus;
}

// ─── API errors ─────────────────────────────────────────────────────

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
