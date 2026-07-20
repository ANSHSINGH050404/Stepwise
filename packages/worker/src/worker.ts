import {
  createStepTools,
  isNonRetryableError,
  isSuspendedError,
  type TaskDefinition,
} from "@stepwise/sdk";
import type { TaskManifestEntry } from "@stepwise/protocol";
import { WorkerApi, type ClaimedRun } from "./api";

export interface StepwiseWorkerOptions {
  /** Control API base URL */
  baseUrl: string;
  /** wk_… token */
  workerToken: string;
  /** Tasks this process can execute */
  tasks: TaskDefinition[];
  /** Optional stable worker id (default: random) */
  workerId?: string;
  version?: string;
  /** How many runs to pull at once */
  maxConcurrent?: number;
  /** Claim poll interval ms when idle */
  pollIntervalMs?: number;
  /** Heartbeat interval ms */
  heartbeatIntervalMs?: number;
  fetch?: typeof fetch;
  logger?: {
    info: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
  };
}

export class StepwiseWorker {
  private readonly api: WorkerApi;
  private readonly tasks = new Map<string, TaskDefinition>();
  private readonly workerId: string;
  private readonly version: string;
  private readonly maxConcurrent: number;
  private readonly pollIntervalMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly log: {
    info: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
  };
  private running = false;
  private active = 0;
  private timers: ReturnType<typeof setInterval>[] = [];

  constructor(opts: StepwiseWorkerOptions) {
    this.api = new WorkerApi({
      baseUrl: opts.baseUrl,
      workerToken: opts.workerToken,
      fetch: opts.fetch,
    });
    for (const t of opts.tasks) {
      this.tasks.set(t.id, t);
    }
    this.workerId =
      opts.workerId ?? `wkr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    this.version = opts.version ?? "0.0.1";
    this.maxConcurrent = Math.max(1, opts.maxConcurrent ?? 1);
    this.pollIntervalMs = opts.pollIntervalMs ?? 1000;
    this.heartbeatIntervalMs = opts.heartbeatIntervalMs ?? 15_000;
    this.log = opts.logger ?? console;
  }

  get id() {
    return this.workerId;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    const manifest: TaskManifestEntry[] = [...this.tasks.values()].map((t) => ({
      id: t.id,
      retry: t.retry,
      concurrencyLimit: t.concurrencyLimit,
    }));

    await this.api.register({
      workerId: this.workerId,
      version: this.version,
      tasks: manifest,
    });
    this.log.info(`[worker] registered ${this.workerId} tasks=${manifest.map((t) => t.id).join(",")}`);

    const hb = setInterval(() => {
      this.api.heartbeat(this.workerId).catch((err) => {
        this.log.error("[worker] heartbeat failed", err);
      });
    }, this.heartbeatIntervalMs);
    this.timers.push(hb);

    const poll = setInterval(() => {
      this.tick().catch((err) => {
        this.log.error("[worker] poll failed", err);
      });
    }, this.pollIntervalMs);
    this.timers.push(poll);

    // Immediate first poll
    await this.tick();
  }

  stop(): void {
    this.running = false;
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.log.info("[worker] stopped");
  }

  private async tick(): Promise<void> {
    if (!this.running) return;
    const slots = this.maxConcurrent - this.active;
    if (slots <= 0) return;

    const { runs } = await this.api.claim(this.workerId, slots);
    for (const run of runs) {
      this.active += 1;
      void this.execute(run)
        .catch((err) => this.log.error("[worker] execute error", err))
        .finally(() => {
          this.active -= 1;
        });
    }
  }

  private async execute(claimed: ClaimedRun): Promise<void> {
    const def = this.tasks.get(claimed.taskId);
    if (!def) {
      await this.api.completeRun(claimed.runId, this.workerId, {
        error: {
          message: `Unknown task: ${claimed.taskId}`,
          nonRetryable: true,
        },
      });
      return;
    }

    this.log.info(
      `[worker] run ${claimed.runId} task=${claimed.taskId} attempt=${claimed.attempt}`,
    );

    const plane = {
      checkpoint: (stepId: string) =>
        this.api.checkpoint(claimed.runId, this.workerId, stepId),
      complete: async (stepId: string, output: unknown) => {
        await this.api.completeStep(
          claimed.runId,
          this.workerId,
          stepId,
          output,
        );
      },
      sleep: (stepId: string, opts: { duration?: string; wakeAt?: string }) =>
        this.api.sleep(claimed.runId, this.workerId, stepId, opts),
      waitForToken: (
        stepId: string,
        opts?: { timeoutMs?: number },
      ) =>
        this.api.waitForToken(
          claimed.runId,
          this.workerId,
          stepId,
          opts,
        ),
    };

    const step = createStepTools(plane);

    try {
      const output = await def.run(claimed.payload, {
        step,
        ctx: {
          runId: claimed.runId,
          attempt: claimed.attempt,
          taskId: claimed.taskId,
        },
      });
      await this.api.completeRun(claimed.runId, this.workerId, { output });
      this.log.info(`[worker] run ${claimed.runId} completed`);
    } catch (err) {
      if (isSuspendedError(err)) {
        this.log.info(
          `[worker] run ${claimed.runId} suspended (${err.kind})`,
        );
        return;
      }

      const message = err instanceof Error ? err.message : String(err);
      const stack = err instanceof Error ? err.stack : undefined;
      const nonRetryable = isNonRetryableError(err);
      await this.api.completeRun(claimed.runId, this.workerId, {
        error: {
          message,
          name: err instanceof Error ? err.name : "Error",
          nonRetryable,
          stack,
        },
      });
      this.log.error(`[worker] run ${claimed.runId} failed: ${message}`);
    }
  }
}

/** Convenience: create and start a worker. */
export async function startWorker(
  opts: StepwiseWorkerOptions,
): Promise<StepwiseWorker> {
  const w = new StepwiseWorker(opts);
  await w.start();
  return w;
}
