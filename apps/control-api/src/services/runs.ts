import { prisma, Prisma, type Environment } from "@stepwise/db";
import { BETA_LIMITS, type RunError } from "@stepwise/protocol";
import { computeBackoffMs, parseRetryConfig } from "../lib/backoff";
import { assertJsonSize } from "../lib/json-size";
import { HttpError } from "../lib/errors";
import { assertMonthlyRunQuota } from "../lib/limits";
import { toRunDetail, toRunSummary } from "../lib/run-serialize";
import { assertRunOwnedByWorker, touchRunLease } from "./workers";

export async function triggerRun(
  environment: Environment,
  taskId: string,
  input: { payload?: unknown; idempotencyKey?: string },
) {
  if (!taskId || taskId.length > BETA_LIMITS.maxTaskIdLength) {
    throw new HttpError(400, "invalid_task_id", "Invalid task id");
  }

  const payload = input.payload ?? {};
  assertJsonSize(payload, BETA_LIMITS.maxPayloadBytes, "payload");

  if (
    input.idempotencyKey &&
    input.idempotencyKey.length > BETA_LIMITS.maxIdempotencyKeyLength
  ) {
    throw new HttpError(400, "invalid_idempotency_key", "Idempotency key too long");
  }

  if (input.idempotencyKey) {
    const existing = await prisma.run.findUnique({
      where: {
        environmentId_idempotencyKey: {
          environmentId: environment.id,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (existing) {
      return { run: toRunSummary(existing), idempotentReplay: true };
    }
  }

  // Count only new runs toward monthly quota (idempotent replays skip this).
  await assertMonthlyRunQuota(environment);

  const task = await prisma.task.findUnique({
    where: {
      environmentId_taskId: {
        environmentId: environment.id,
        taskId,
      },
    },
  });

  try {
    const run = await prisma.run.create({
      data: {
        environmentId: environment.id,
        taskId,
        taskRecordId: task?.id ?? null,
        status: "queued",
        payload: payload as Prisma.InputJsonValue,
        attempt: 0,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });
    return { run: toRunSummary(run), idempotentReplay: false };
  } catch (err) {
    // Race on idempotency unique
    if (
      input.idempotencyKey &&
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "P2002"
    ) {
      const existing = await prisma.run.findUnique({
        where: {
          environmentId_idempotencyKey: {
            environmentId: environment.id,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existing) {
        return { run: toRunSummary(existing), idempotentReplay: true };
      }
    }
    throw err;
  }
}

export async function listRuns(
  environment: Environment,
  opts?: { limit?: number; status?: string },
) {
  const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
  const runs = await prisma.run.findMany({
    where: {
      environmentId: environment.id,
      ...(opts?.status ? { status: opts.status } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return { runs: runs.map(toRunSummary) };
}

export async function getRun(environment: Environment, runId: string) {
  const run = await prisma.run.findFirst({
    where: { id: runId, environmentId: environment.id },
    include: { steps: true },
  });
  if (!run) {
    throw new HttpError(404, "run_not_found", "Run not found");
  }
  return { run: toRunDetail(run) };
}

export async function completeRun(
  environment: Environment,
  runId: string,
  input: {
    workerId: string;
    output?: unknown;
    error?: RunError;
  },
) {
  const run = await assertRunOwnedByWorker(
    environment.id,
    runId,
    input.workerId,
  );
  await touchRunLease(runId, input.workerId);

  if (input.error) {
    return failRun(environment, run, input.error);
  }

  const output = input.output ?? null;
  assertJsonSize(output, BETA_LIMITS.maxRunOutputBytes, "run output");

  const updated = await prisma.run.update({
    where: { id: run.id },
    data: {
      status: "completed",
      output:
        output === null
          ? Prisma.DbNull
          : (output as Prisma.InputJsonValue),
      error: Prisma.DbNull,
      lockedByWorkerId: null,
      lockedUntil: null,
      wakeAt: null,
      nextRetryAt: null,
      completedAt: new Date(),
    },
  });

  return {
    ok: true as const,
    status: updated.status,
    nextRetryAt: null as string | null,
  };
}

async function failRun(
  environment: Environment,
  run: {
    id: string;
    attempt: number;
    taskId: string;
    taskRecordId: string | null;
  },
  error: RunError,
) {
  const task = run.taskRecordId
    ? await prisma.task.findUnique({ where: { id: run.taskRecordId } })
    : await prisma.task.findUnique({
        where: {
          environmentId_taskId: {
            environmentId: environment.id,
            taskId: run.taskId,
          },
        },
      });

  const retry = parseRetryConfig(task?.retryConfig);
  const nonRetryable = Boolean(error.nonRetryable);
  const exhausted = run.attempt >= retry.maxAttempts;

  if (nonRetryable || exhausted) {
    const updated = await prisma.run.update({
      where: { id: run.id },
      data: {
        status: "failed",
        error: error as unknown as Prisma.InputJsonValue,
        lockedByWorkerId: null,
        lockedUntil: null,
        wakeAt: null,
        nextRetryAt: null,
        completedAt: new Date(),
      },
    });
    return {
      ok: true as const,
      status: updated.status,
      nextRetryAt: null as string | null,
    };
  }

  const delay = computeBackoffMs(retry, run.attempt);
  const nextRetryAt = new Date(Date.now() + delay);

  // Clear non-completed steps so they can re-execute; keep memoized completed.
  await prisma.step.deleteMany({
    where: {
      runId: run.id,
      status: { not: "completed" },
    },
  });

  const updated = await prisma.run.update({
    where: { id: run.id },
    data: {
      status: "queued",
      error: error as unknown as Prisma.InputJsonValue,
      lockedByWorkerId: null,
      lockedUntil: null,
      wakeAt: null,
      nextRetryAt,
      completedAt: null,
    },
  });

  return {
    ok: true as const,
    status: updated.status,
    nextRetryAt: nextRetryAt.toISOString(),
  };
}
