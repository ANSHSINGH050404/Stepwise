import { prisma, type Environment, type Prisma } from "@stepwise/db";
import {
  BETA_LIMITS,
  type TaskManifestEntry,
  type ClaimedRun,
} from "@stepwise/protocol";
import { normalizeRetry } from "../lib/backoff";
import { HttpError } from "../lib/errors";
import { clampTaskConcurrency } from "../lib/limits";

export async function registerWorker(
  environment: Environment,
  input: {
    workerId: string;
    version: string;
    tasks: TaskManifestEntry[];
  },
) {
  if (!input.workerId?.trim()) {
    throw new HttpError(400, "invalid_body", "workerId is required");
  }
  if (!Array.isArray(input.tasks) || input.tasks.length === 0) {
    throw new HttpError(400, "invalid_body", "tasks must be a non-empty array");
  }

  for (const t of input.tasks) {
    if (!t.id || t.id.length > BETA_LIMITS.maxTaskIdLength) {
      throw new HttpError(400, "invalid_task_id", `Invalid task id: ${t.id}`);
    }
  }

  const activeCount = await prisma.workerSession.count({
    where: { environmentId: environment.id, active: true },
  });
  const existing = await prisma.workerSession.findUnique({
    where: {
      environmentId_workerId: {
        environmentId: environment.id,
        workerId: input.workerId,
      },
    },
  });
  if (!existing && activeCount >= BETA_LIMITS.maxWorkersPerEnv) {
    throw new HttpError(
      403,
      "worker_limit",
      `Max ${BETA_LIMITS.maxWorkersPerEnv} active workers per environment`,
    );
  }

  const session = await prisma.workerSession.upsert({
    where: {
      environmentId_workerId: {
        environmentId: environment.id,
        workerId: input.workerId,
      },
    },
    create: {
      environmentId: environment.id,
      workerId: input.workerId,
      version: input.version || "0.0.0",
      tasks: input.tasks as unknown as Prisma.InputJsonValue,
      active: true,
      lastHeartbeatAt: new Date(),
    },
    update: {
      version: input.version || "0.0.0",
      tasks: input.tasks as unknown as Prisma.InputJsonValue,
      active: true,
      lastHeartbeatAt: new Date(),
    },
  });

  for (const t of input.tasks) {
    const retry = normalizeRetry(t.retry);
    const concurrencyLimit = clampTaskConcurrency(t.concurrencyLimit);
    await prisma.task.upsert({
      where: {
        environmentId_taskId: {
          environmentId: environment.id,
          taskId: t.id,
        },
      },
      create: {
        environmentId: environment.id,
        taskId: t.id,
        version: input.version || "0.0.0",
        retryConfig: retry as unknown as Prisma.InputJsonValue,
        concurrencyLimit,
      },
      update: {
        version: input.version || "0.0.0",
        retryConfig: retry as unknown as Prisma.InputJsonValue,
        concurrencyLimit,
      },
    });
  }

  return {
    ok: true as const,
    environmentId: environment.id,
    sessionId: session.id,
  };
}

export async function heartbeatWorker(
  environment: Environment,
  workerId: string,
) {
  if (!workerId?.trim()) {
    throw new HttpError(400, "invalid_body", "workerId is required");
  }
  const updated = await prisma.workerSession.updateMany({
    where: { environmentId: environment.id, workerId },
    data: { lastHeartbeatAt: new Date(), active: true },
  });
  if (updated.count === 0) {
    throw new HttpError(
      404,
      "worker_not_registered",
      "Worker not registered for this environment",
    );
  }
  return { ok: true as const };
}

export async function claimRuns(
  environment: Environment,
  input: { workerId: string; max?: number },
): Promise<{ runs: ClaimedRun[] }> {
  if (!input.workerId?.trim()) {
    throw new HttpError(400, "invalid_body", "workerId is required");
  }

  const session = await prisma.workerSession.findUnique({
    where: {
      environmentId_workerId: {
        environmentId: environment.id,
        workerId: input.workerId,
      },
    },
  });
  if (!session || !session.active) {
    throw new HttpError(
      404,
      "worker_not_registered",
      "Worker not registered or inactive",
    );
  }

  const want = Math.min(Math.max(input.max ?? 1, 1), 10);
  const now = new Date();
  const maxConc = Math.min(
    environment.maxConcurrency,
    BETA_LIMITS.maxEnvConcurrency,
  );

  const claimed: ClaimedRun[] = [];

  await prisma.$transaction(async (tx) => {
    const runningCount = await tx.run.count({
      where: {
        environmentId: environment.id,
        status: "running",
      },
    });
    let capacity = Math.max(0, maxConc - runningCount);
    if (capacity === 0) return;

    // Eligible queued runs (ready now)
    const candidates = await tx.run.findMany({
      where: {
        environmentId: environment.id,
        status: "queued",
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
      },
      orderBy: { createdAt: "asc" },
      take: Math.min(want * 3, 30),
    });

    for (const run of candidates) {
      if (claimed.length >= want || capacity <= 0) break;

      const task = await tx.task.findUnique({
        where: {
          environmentId_taskId: {
            environmentId: environment.id,
            taskId: run.taskId,
          },
        },
      });

      if (task?.concurrencyLimit != null) {
        const taskRunning = await tx.run.count({
          where: {
            environmentId: environment.id,
            taskId: run.taskId,
            status: "running",
          },
        });
        if (taskRunning >= task.concurrencyLimit) {
          continue;
        }
      }

      const wasFailureRetry = run.nextRetryAt != null;
      let nextAttempt = run.attempt;
      if (run.attempt === 0) {
        nextAttempt = 1;
      } else if (wasFailureRetry) {
        nextAttempt = run.attempt + 1;
      }
      // resume after waiting: keep attempt

      const lockedUntil = new Date(now.getTime() + BETA_LIMITS.defaultLeaseMs);

      const updated = await tx.run.updateMany({
        where: {
          id: run.id,
          status: "queued",
        },
        data: {
          status: "running",
          attempt: nextAttempt,
          lockedByWorkerId: input.workerId,
          lockedUntil,
          nextRetryAt: null,
          wakeAt: null,
          startedAt: run.startedAt ?? now,
          taskRecordId: task?.id ?? run.taskRecordId,
        },
      });

      if (updated.count !== 1) continue;

      claimed.push({
        runId: run.id,
        taskId: run.taskId,
        attempt: nextAttempt,
        payload: run.payload,
        lockedUntil: lockedUntil.toISOString(),
      });
      capacity -= 1;
    }
  });

  // Touch worker heartbeat on claim
  await prisma.workerSession.updateMany({
    where: {
      environmentId: environment.id,
      workerId: input.workerId,
    },
    data: { lastHeartbeatAt: new Date() },
  });

  return { runs: claimed };
}

/** Ensure the run is locked by this worker and running. */
export async function assertRunOwnedByWorker(
  environmentId: string,
  runId: string,
  workerId: string,
) {
  const run = await prisma.run.findFirst({
    where: { id: runId, environmentId },
  });
  if (!run) {
    throw new HttpError(404, "run_not_found", "Run not found");
  }
  if (run.status !== "running") {
    throw new HttpError(
      409,
      "run_not_running",
      `Run is ${run.status}, expected running`,
    );
  }
  if (run.lockedByWorkerId !== workerId) {
    throw new HttpError(
      403,
      "run_not_owned",
      "Run is not locked by this worker",
    );
  }
  if (run.lockedUntil && run.lockedUntil < new Date()) {
    throw new HttpError(409, "lease_expired", "Run lease has expired");
  }
  return run;
}

/** Extend lease on activity. */
export async function touchRunLease(runId: string, workerId: string) {
  const lockedUntil = new Date(Date.now() + BETA_LIMITS.defaultLeaseMs);
  await prisma.run.updateMany({
    where: {
      id: runId,
      lockedByWorkerId: workerId,
      status: "running",
    },
    data: { lockedUntil },
  });
  return lockedUntil;
}
