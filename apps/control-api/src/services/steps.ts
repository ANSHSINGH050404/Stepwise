import { prisma, Prisma, type Environment } from "@stepwise/db";
import { BETA_LIMITS } from "@stepwise/protocol";
import { parseDurationMs } from "../lib/duration";
import { assertJsonSize } from "../lib/json-size";
import { randomToken } from "../lib/crypto";
import { HttpError } from "../lib/errors";
import { clampWaitTokenTimeoutMs } from "../lib/limits";
import { assertRunOwnedByWorker, touchRunLease } from "./workers";

function assertStepId(stepId: string) {
  if (!stepId || stepId.length > BETA_LIMITS.maxStepIdLength) {
    throw new HttpError(400, "invalid_step_id", "Invalid step id");
  }
}

export async function checkpointStep(
  environment: Environment,
  runId: string,
  input: { workerId: string; stepId: string },
) {
  assertStepId(input.stepId);
  const run = await assertRunOwnedByWorker(
    environment.id,
    runId,
    input.workerId,
  );
  await touchRunLease(runId, input.workerId);

  const existing = await prisma.step.findUnique({
    where: {
      runId_stepId: { runId: run.id, stepId: input.stepId },
    },
  });

  if (existing?.status === "completed") {
    return {
      status: "completed" as const,
      output: existing.output ?? undefined,
    };
  }

  if (!existing) {
    await prisma.step.create({
      data: {
        runId: run.id,
        stepId: input.stepId,
        status: "running",
        attempt: run.attempt,
      },
    });
  } else if (existing.status !== "running") {
    await prisma.step.update({
      where: { id: existing.id },
      data: { status: "running", attempt: run.attempt, error: Prisma.DbNull },
    });
  }

  return { status: "pending" as const };
}

export async function completeStep(
  environment: Environment,
  runId: string,
  input: { workerId: string; stepId: string; output: unknown },
) {
  assertStepId(input.stepId);
  const run = await assertRunOwnedByWorker(
    environment.id,
    runId,
    input.workerId,
  );
  await touchRunLease(runId, input.workerId);
  assertJsonSize(input.output, BETA_LIMITS.maxStepOutputBytes, "step output");

  const existing = await prisma.step.findUnique({
    where: {
      runId_stepId: { runId: run.id, stepId: input.stepId },
    },
  });

  if (existing?.status === "completed") {
    // Idempotent complete — return ok with cached
    return { ok: true as const, stepId: input.stepId };
  }

  if (existing) {
    await prisma.step.update({
      where: { id: existing.id },
      data: {
        status: "completed",
        output: input.output as Prisma.InputJsonValue,
        attempt: run.attempt,
        completedAt: new Date(),
        error: Prisma.DbNull,
      },
    });
  } else {
    await prisma.step.create({
      data: {
        runId: run.id,
        stepId: input.stepId,
        status: "completed",
        output: input.output as Prisma.InputJsonValue,
        attempt: run.attempt,
        completedAt: new Date(),
      },
    });
  }

  return { ok: true as const, stepId: input.stepId };
}

export async function sleepStep(
  environment: Environment,
  runId: string,
  input: {
    workerId: string;
    stepId: string;
    duration?: string;
    wakeAt?: string;
  },
) {
  assertStepId(input.stepId);
  const run = await assertRunOwnedByWorker(
    environment.id,
    runId,
    input.workerId,
  );

  // Replay: if sleep step already completed, re-suspend only if run not past it —
  // actually on replay, checkpoint would return completed and SDK skips sleep.
  // If worker still calls sleep after completed, treat as already done → check status.
  const existing = await prisma.step.findUnique({
    where: {
      runId_stepId: { runId: run.id, stepId: input.stepId },
    },
  });
  if (existing?.status === "completed") {
    const out = existing.output as { wakeAt?: string } | null;
    return {
      suspended: true as const,
      wakeAt: out?.wakeAt ?? new Date().toISOString(),
      alreadyCompleted: true,
    };
  }

  let wakeAt: Date;
  if (input.wakeAt) {
    wakeAt = new Date(input.wakeAt);
    if (Number.isNaN(wakeAt.getTime())) {
      throw new HttpError(400, "invalid_wake_at", "Invalid wakeAt");
    }
  } else if (input.duration) {
    try {
      wakeAt = new Date(Date.now() + parseDurationMs(input.duration));
    } catch (e) {
      throw new HttpError(
        400,
        "invalid_duration",
        e instanceof Error ? e.message : "Invalid duration",
      );
    }
  } else {
    throw new HttpError(
      400,
      "invalid_body",
      "Provide duration or wakeAt for sleep",
    );
  }

  const output = {
    type: "sleep",
    wakeAt: wakeAt.toISOString(),
  };

  await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.step.update({
        where: { id: existing.id },
        data: {
          status: "completed",
          output: output as unknown as Prisma.InputJsonValue,
          attempt: run.attempt,
          completedAt: new Date(),
        },
      });
    } else {
      await tx.step.create({
        data: {
          runId: run.id,
          stepId: input.stepId,
          status: "completed",
          output: output as unknown as Prisma.InputJsonValue,
          attempt: run.attempt,
          completedAt: new Date(),
        },
      });
    }

    await tx.run.update({
      where: { id: run.id },
      data: {
        status: "waiting",
        wakeAt,
        nextRetryAt: null,
        lockedByWorkerId: null,
        lockedUntil: null,
      },
    });
  });

  return {
    suspended: true as const,
    wakeAt: wakeAt.toISOString(),
  };
}

export async function waitForTokenStep(
  environment: Environment,
  runId: string,
  input: {
    workerId: string;
    stepId: string;
    timeoutMs?: number;
  },
) {
  assertStepId(input.stepId);
  const run = await assertRunOwnedByWorker(
    environment.id,
    runId,
    input.workerId,
  );

  const existing = await prisma.step.findUnique({
    where: {
      runId_stepId: { runId: run.id, stepId: input.stepId },
    },
  });

  if (existing?.status === "completed") {
    const out = existing.output as {
      type?: string;
      token?: string;
      expiresAt?: string;
      result?: unknown;
    } | null;

    // If wait already completed with a result (token finished), return that path
    // for replay: suspended false isn't the model — checkpoint should short-circuit.
    // Worker calling wait again after complete: if result present, don't re-wait.
    if (out?.type === "wait" && "result" in (out ?? {})) {
      return {
        suspended: false as const,
        alreadyCompleted: true,
        output: out.result,
      };
    }
    if (out?.token) {
      return {
        suspended: true as const,
        token: out.token,
        expiresAt: out.expiresAt ?? new Date().toISOString(),
        alreadyCompleted: true,
      };
    }
  }

  const timeoutMs = clampWaitTokenTimeoutMs(input.timeoutMs);
  const expiresAt = new Date(Date.now() + timeoutMs);
  const token = `wt_${randomToken(24)}`;

  const output = {
    type: "wait",
    token,
    expiresAt: expiresAt.toISOString(),
  };

  await prisma.$transaction(async (tx) => {
    await tx.waitToken.create({
      data: {
        token,
        runId: run.id,
        stepId: input.stepId,
        status: "pending",
        expiresAt,
      },
    });

    if (existing) {
      await tx.step.update({
        where: { id: existing.id },
        data: {
          status: "completed",
          output: output as unknown as Prisma.InputJsonValue,
          attempt: run.attempt,
          completedAt: new Date(),
        },
      });
    } else {
      await tx.step.create({
        data: {
          runId: run.id,
          stepId: input.stepId,
          status: "completed",
          output: output as unknown as Prisma.InputJsonValue,
          attempt: run.attempt,
          completedAt: new Date(),
        },
      });
    }

    await tx.run.update({
      where: { id: run.id },
      data: {
        status: "waiting",
        wakeAt: null,
        nextRetryAt: null,
        lockedByWorkerId: null,
        lockedUntil: null,
      },
    });
  });

  return {
    suspended: true as const,
    token,
    expiresAt: expiresAt.toISOString(),
  };
}
