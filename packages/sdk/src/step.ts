import { SuspendedError } from "./errors";

/** HTTP-ish client surface used by step tools (implemented by worker). */
export interface StepControlPlane {
  checkpoint(stepId: string): Promise<{
    status: "completed" | "pending" | "running";
    output?: unknown;
  }>;
  complete(stepId: string, output: unknown): Promise<void>;
  sleep(
    stepId: string,
    opts: { duration?: string; wakeAt?: string },
  ): Promise<{ suspended: true; wakeAt: string }>;
  waitForToken(
    stepId: string,
    opts?: { timeoutMs?: number },
  ): Promise<
    | { suspended: true; token: string; expiresAt: string }
    | { suspended: false; alreadyCompleted: true; output?: unknown }
  >;
}

export interface StepTools {
  /**
   * Durable unit of work. On replay, returns cached output if the step
   * already completed (fn is not re-executed).
   */
  run<T>(stepId: string, fn: () => Promise<T> | T): Promise<T>;
  /** Suspend until duration elapses (control plane wakes the run). */
  sleep(stepId: string, duration: string): Promise<void>;
  /**
   * Suspend until an external caller completes the wait token.
   * Returns the token output after resume/replay.
   */
  waitForToken(
    stepId: string,
    opts?: { timeoutMs?: number },
  ): Promise<unknown>;
}

export function createStepTools(plane: StepControlPlane): StepTools {
  return {
    async run<T>(stepId: string, fn: () => Promise<T> | T): Promise<T> {
      const cp = await plane.checkpoint(stepId);
      if (cp.status === "completed") {
        return cp.output as T;
      }
      const output = await fn();
      await plane.complete(stepId, output);
      return output;
    },

    async sleep(stepId: string, duration: string): Promise<void> {
      // If already completed (replay), skip suspend.
      const cp = await plane.checkpoint(stepId);
      if (cp.status === "completed") {
        return;
      }
      const res = await plane.sleep(stepId, { duration });
      throw new SuspendedError(`Suspended: sleep ${stepId}`, "sleep", {
        wakeAt: res.wakeAt,
        stepId,
      });
    },

    async waitForToken(
      stepId: string,
      opts?: { timeoutMs?: number },
    ): Promise<unknown> {
      // Replay: completed wait with result
      const cp = await plane.checkpoint(stepId);
      if (cp.status === "completed") {
        const out = cp.output as {
          type?: string;
          result?: unknown;
          token?: string;
        } | null;
        if (out && "result" in out) {
          return out.result;
        }
        // Completed without result yet shouldn't happen while running after
        // token complete (result is written). If only token metadata, re-wait
        // is wrong — plane.waitForToken handles alreadyCompleted.
      }

      const res = await plane.waitForToken(stepId, opts);
      if ("alreadyCompleted" in res && res.alreadyCompleted && !res.suspended) {
        return res.output;
      }
      if (res.suspended) {
        throw new SuspendedError(
          `Suspended: waitForToken ${stepId}`,
          "waitForToken",
          {
            token: res.token,
            expiresAt: res.expiresAt,
            stepId,
          },
        );
      }
      return undefined;
    },
  };
}
