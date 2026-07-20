import type { RetryConfig } from "@stepwise/protocol";
import type { StepTools } from "./step";

export interface TaskContext {
  runId: string;
  attempt: number;
  taskId: string;
  environmentId?: string;
}

export interface RunTools {
  step: StepTools;
  ctx: TaskContext;
}

export type TaskRunFn<TPayload = unknown, TOutput = unknown> = (
  payload: TPayload,
  tools: RunTools,
) => Promise<TOutput>;

export interface TaskDefinition<TPayload = unknown, TOutput = unknown> {
  id: string;
  retry?: RetryConfig;
  concurrencyLimit?: number;
  run: TaskRunFn<TPayload, TOutput>;
}

/** Define a durable workflow task. */
export function task<TPayload = unknown, TOutput = unknown>(
  def: TaskDefinition<TPayload, TOutput>,
): TaskDefinition<TPayload, TOutput> {
  if (!def.id || typeof def.id !== "string") {
    throw new Error("task() requires a stable string id");
  }
  if (typeof def.run !== "function") {
    throw new Error("task() requires a run function");
  }
  return def;
}
