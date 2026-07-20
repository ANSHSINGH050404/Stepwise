import { prisma, type Environment, type Prisma } from "@stepwise/db";
import { BETA_LIMITS, type RunError } from "@stepwise/protocol";
import { assertJsonSize } from "../lib/json-size";
import { HttpError } from "../lib/errors";

export async function completeWaitToken(
  environment: Environment,
  token: string,
  input: { output?: unknown },
) {
  const wt = await prisma.waitToken.findUnique({ where: { token } });
  if (!wt) {
    throw new HttpError(404, "token_not_found", "Wait token not found");
  }

  const run = await prisma.run.findFirst({
    where: { id: wt.runId, environmentId: environment.id },
  });
  if (!run) {
    throw new HttpError(404, "token_not_found", "Wait token not found");
  }

  if (wt.status !== "pending") {
    throw new HttpError(
      409,
      "token_not_pending",
      `Token is already ${wt.status}`,
    );
  }

  if (wt.expiresAt < new Date()) {
    await prisma.waitToken.update({
      where: { id: wt.id },
      data: { status: "expired" },
    });
    throw new HttpError(410, "token_expired", "Wait token has expired");
  }

  const output = input.output ?? null;
  assertJsonSize(output, BETA_LIMITS.maxStepOutputBytes, "token output");

  await prisma.$transaction(async (tx) => {
    await tx.waitToken.update({
      where: { id: wt.id },
      data: {
        status: "completed",
        output: output as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });

    // Update memoized wait step output to include result for replay
    const step = await tx.step.findUnique({
      where: {
        runId_stepId: { runId: run.id, stepId: wt.stepId },
      },
    });
    if (step) {
      const prev = (step.output as Record<string, unknown>) ?? {};
      await tx.step.update({
        where: { id: step.id },
        data: {
          output: {
            ...prev,
            type: "wait",
            result: output,
          } as Prisma.InputJsonValue,
        },
      });
    }

    if (run.status === "waiting") {
      await tx.run.update({
        where: { id: run.id },
        data: {
          status: "queued",
          wakeAt: null,
          lockedByWorkerId: null,
          lockedUntil: null,
        },
      });
    }
  });

  const updated = await prisma.run.findUniqueOrThrow({ where: { id: run.id } });
  return {
    ok: true as const,
    runId: updated.id,
    status: updated.status,
  };
}

export async function failWaitToken(
  environment: Environment,
  token: string,
  input: { error?: RunError },
) {
  const wt = await prisma.waitToken.findUnique({ where: { token } });
  if (!wt) {
    throw new HttpError(404, "token_not_found", "Wait token not found");
  }

  const run = await prisma.run.findFirst({
    where: { id: wt.runId, environmentId: environment.id },
  });
  if (!run) {
    throw new HttpError(404, "token_not_found", "Wait token not found");
  }

  if (wt.status !== "pending") {
    throw new HttpError(
      409,
      "token_not_pending",
      `Token is already ${wt.status}`,
    );
  }

  const error: RunError = input.error ?? {
    message: "Wait token failed",
    nonRetryable: true,
  };

  await prisma.$transaction(async (tx) => {
    await tx.waitToken.update({
      where: { id: wt.id },
      data: {
        status: "failed",
        error: error as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });

    await tx.run.update({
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
  });

  const updated = await prisma.run.findUniqueOrThrow({ where: { id: run.id } });
  return {
    ok: true as const,
    runId: updated.id,
    status: updated.status,
  };
}
