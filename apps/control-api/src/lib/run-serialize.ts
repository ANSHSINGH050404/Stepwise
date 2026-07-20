import type { Run, Step } from "@stepwise/db";
import type { RunDetail, RunError, RunSummary, StepSummary } from "@stepwise/protocol";

export function toRunSummary(run: Run): RunSummary {
  return {
    id: run.id,
    environmentId: run.environmentId,
    taskId: run.taskId,
    status: run.status as RunSummary["status"],
    attempt: run.attempt,
    payload: run.payload,
    output: run.output ?? null,
    error: (run.error as RunError | null) ?? null,
    idempotencyKey: run.idempotencyKey,
    wakeAt: run.wakeAt?.toISOString() ?? null,
    nextRetryAt: run.nextRetryAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
  };
}

export function toStepSummary(step: Step): StepSummary {
  return {
    id: step.id,
    runId: step.runId,
    stepId: step.stepId,
    status: step.status as StepSummary["status"],
    attempt: step.attempt,
    output: step.output ?? null,
    error: (step.error as RunError | null) ?? null,
    createdAt: step.createdAt.toISOString(),
    updatedAt: step.updatedAt.toISOString(),
    completedAt: step.completedAt?.toISOString() ?? null,
  };
}

export function toRunDetail(run: Run & { steps: Step[] }): RunDetail {
  return {
    ...toRunSummary(run),
    steps: run.steps
      .slice()
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(toStepSummary),
  };
}
