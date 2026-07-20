import { Hono } from "hono";
import type { TaskManifestEntry, RunError } from "@stepwise/protocol";
import {
  requireSecretKey,
  requireWorkerToken,
  type KeyAuthVariables,
} from "../../middleware/auth-keys";
import { handleError, HttpError } from "../../lib/errors";
import { getRun, listRuns, triggerRun, completeRun } from "../../services/runs";
import {
  completeWaitToken,
  failWaitToken,
} from "../../services/wait-tokens";
import {
  claimRuns,
  heartbeatWorker,
  registerWorker,
} from "../../services/workers";
import {
  checkpointStep,
  completeStep,
  sleepStep,
  waitForTokenStep,
} from "../../services/steps";

/**
 * Unified /v1 router. Secret-key and worker-token middleware are applied
 * per-route so sk_ and wk_ do not conflict on the same mount path.
 */
export const v1Routes = new Hono<{ Variables: KeyAuthVariables }>();

// ── Machine API (sk_) ───────────────────────────────────────────────

v1Routes.post("/tasks/:taskId/trigger", requireSecretKey, async (c) => {
  try {
    const env = c.get("environment");
    const body = (await c.req.json().catch(() => ({}))) as {
      payload?: unknown;
      idempotencyKey?: string;
    };
    const result = await triggerRun(env, c.req.param("taskId"), body);
    return c.json(result, result.idempotentReplay ? 200 : 201);
  } catch (err) {
    return handleError(c, err);
  }
});

v1Routes.get("/runs", requireSecretKey, async (c) => {
  try {
    const env = c.get("environment");
    const limit = c.req.query("limit")
      ? Number(c.req.query("limit"))
      : undefined;
    const status = c.req.query("status") ?? undefined;
    return c.json(await listRuns(env, { limit, status }));
  } catch (err) {
    return handleError(c, err);
  }
});

v1Routes.get("/runs/:runId", requireSecretKey, async (c) => {
  try {
    const env = c.get("environment");
    return c.json(await getRun(env, c.req.param("runId")));
  } catch (err) {
    return handleError(c, err);
  }
});

v1Routes.post(
  "/wait-tokens/:token/complete",
  requireSecretKey,
  async (c) => {
    try {
      const env = c.get("environment");
      const body = (await c.req.json().catch(() => ({}))) as {
        output?: unknown;
      };
      return c.json(
        await completeWaitToken(env, c.req.param("token"), body),
      );
    } catch (err) {
      return handleError(c, err);
    }
  },
);

v1Routes.post("/wait-tokens/:token/fail", requireSecretKey, async (c) => {
  try {
    const env = c.get("environment");
    const body = (await c.req.json().catch(() => ({}))) as {
      error?: { message?: string; nonRetryable?: boolean };
    };
    if (body.error && !body.error.message) {
      throw new HttpError(400, "invalid_body", "error.message required");
    }
    return c.json(
      await failWaitToken(env, c.req.param("token"), {
        error: body.error
          ? {
              message: body.error.message ?? "Wait token failed",
              nonRetryable: body.error.nonRetryable ?? true,
            }
          : undefined,
      }),
    );
  } catch (err) {
    return handleError(c, err);
  }
});

// ── Worker API (wk_) ────────────────────────────────────────────────

v1Routes.post("/worker/register", requireWorkerToken, async (c) => {
  try {
    const env = c.get("environment");
    const body = (await c.req.json()) as {
      workerId?: string;
      version?: string;
      tasks?: TaskManifestEntry[];
    };
    if (!body.workerId || !body.tasks) {
      throw new HttpError(400, "invalid_body", "workerId and tasks required");
    }
    return c.json(
      await registerWorker(env, {
        workerId: body.workerId,
        version: body.version ?? "0.0.0",
        tasks: body.tasks,
      }),
    );
  } catch (err) {
    return handleError(c, err);
  }
});

v1Routes.post("/worker/heartbeat", requireWorkerToken, async (c) => {
  try {
    const env = c.get("environment");
    const body = (await c.req.json()) as { workerId?: string };
    if (!body.workerId) {
      throw new HttpError(400, "invalid_body", "workerId required");
    }
    return c.json(await heartbeatWorker(env, body.workerId));
  } catch (err) {
    return handleError(c, err);
  }
});

v1Routes.post("/worker/claim", requireWorkerToken, async (c) => {
  try {
    const env = c.get("environment");
    const body = (await c.req.json()) as { workerId?: string; max?: number };
    if (!body.workerId) {
      throw new HttpError(400, "invalid_body", "workerId required");
    }
    return c.json(
      await claimRuns(env, { workerId: body.workerId, max: body.max }),
    );
  } catch (err) {
    return handleError(c, err);
  }
});

v1Routes.post(
  "/runs/:runId/steps/checkpoint",
  requireWorkerToken,
  async (c) => {
    try {
      const env = c.get("environment");
      const body = (await c.req.json()) as {
        workerId?: string;
        stepId?: string;
      };
      if (!body.workerId || !body.stepId) {
        throw new HttpError(400, "invalid_body", "workerId and stepId required");
      }
      return c.json(
        await checkpointStep(env, c.req.param("runId"), {
          workerId: body.workerId,
          stepId: body.stepId,
        }),
      );
    } catch (err) {
      return handleError(c, err);
    }
  },
);

v1Routes.post("/runs/:runId/steps/complete", requireWorkerToken, async (c) => {
  try {
    const env = c.get("environment");
    const body = (await c.req.json()) as {
      workerId?: string;
      stepId?: string;
      output?: unknown;
    };
    if (!body.workerId || !body.stepId) {
      throw new HttpError(400, "invalid_body", "workerId and stepId required");
    }
    return c.json(
      await completeStep(env, c.req.param("runId"), {
        workerId: body.workerId,
        stepId: body.stepId,
        output: body.output ?? null,
      }),
    );
  } catch (err) {
    return handleError(c, err);
  }
});

v1Routes.post("/runs/:runId/steps/sleep", requireWorkerToken, async (c) => {
  try {
    const env = c.get("environment");
    const body = (await c.req.json()) as {
      workerId?: string;
      stepId?: string;
      duration?: string;
      wakeAt?: string;
    };
    if (!body.workerId || !body.stepId) {
      throw new HttpError(400, "invalid_body", "workerId and stepId required");
    }
    return c.json(
      await sleepStep(env, c.req.param("runId"), {
        workerId: body.workerId,
        stepId: body.stepId,
        duration: body.duration,
        wakeAt: body.wakeAt,
      }),
    );
  } catch (err) {
    return handleError(c, err);
  }
});

v1Routes.post(
  "/runs/:runId/steps/wait-for-token",
  requireWorkerToken,
  async (c) => {
    try {
      const env = c.get("environment");
      const body = (await c.req.json()) as {
        workerId?: string;
        stepId?: string;
        timeoutMs?: number;
      };
      if (!body.workerId || !body.stepId) {
        throw new HttpError(400, "invalid_body", "workerId and stepId required");
      }
      return c.json(
        await waitForTokenStep(env, c.req.param("runId"), {
          workerId: body.workerId,
          stepId: body.stepId,
          timeoutMs: body.timeoutMs,
        }),
      );
    } catch (err) {
      return handleError(c, err);
    }
  },
);

v1Routes.post("/runs/:runId/complete", requireWorkerToken, async (c) => {
  try {
    const env = c.get("environment");
    const body = (await c.req.json()) as {
      workerId?: string;
      output?: unknown;
      error?: RunError;
    };
    if (!body.workerId) {
      throw new HttpError(400, "invalid_body", "workerId required");
    }
    if (body.output !== undefined && body.error) {
      throw new HttpError(
        400,
        "invalid_body",
        "Provide either output or error, not both",
      );
    }
    return c.json(
      await completeRun(env, c.req.param("runId"), {
        workerId: body.workerId,
        output: body.output,
        error: body.error,
      }),
    );
  } catch (err) {
    return handleError(c, err);
  }
});
