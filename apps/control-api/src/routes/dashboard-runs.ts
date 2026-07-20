import { Hono } from "hono";
import { prisma } from "@stepwise/db";
import { handleError, HttpError } from "../lib/errors";
import {
  loadSession,
  requireUser,
  type AppVariables,
} from "../middleware/session";
import { getRun, listRuns, triggerRun } from "../services/runs";

/**
 * Session-auth routes so the dashboard can list/trigger runs without
 * holding sk_ secrets in the browser after the one-time key reveal.
 */
export const dashboardRunRoutes = new Hono<{ Variables: AppVariables }>();

dashboardRunRoutes.use("*", loadSession, requireUser);

async function envForUser(
  userId: string,
  projectId: string,
  environmentId: string,
) {
  const env = await prisma.environment.findFirst({
    where: {
      id: environmentId,
      projectId,
      project: { userId },
    },
  });
  if (!env) {
    throw new HttpError(404, "environment_not_found", "Environment not found");
  }
  return env;
}

dashboardRunRoutes.get(
  "/:projectId/environments/:environmentId/runs",
  async (c) => {
    try {
      const user = c.get("user")!;
      const env = await envForUser(
        user.id,
        c.req.param("projectId"),
        c.req.param("environmentId"),
      );
      const limit = c.req.query("limit")
        ? Number(c.req.query("limit"))
        : undefined;
      const status = c.req.query("status") ?? undefined;
      return c.json(await listRuns(env, { limit, status }));
    } catch (err) {
      return handleError(c, err);
    }
  },
);

dashboardRunRoutes.get(
  "/:projectId/environments/:environmentId/runs/:runId",
  async (c) => {
    try {
      const user = c.get("user")!;
      const env = await envForUser(
        user.id,
        c.req.param("projectId"),
        c.req.param("environmentId"),
      );
      return c.json(await getRun(env, c.req.param("runId")));
    } catch (err) {
      return handleError(c, err);
    }
  },
);

dashboardRunRoutes.post(
  "/:projectId/environments/:environmentId/tasks/:taskId/trigger",
  async (c) => {
    try {
      const user = c.get("user")!;
      const env = await envForUser(
        user.id,
        c.req.param("projectId"),
        c.req.param("environmentId"),
      );
      const body = (await c.req.json().catch(() => ({}))) as {
        payload?: unknown;
        idempotencyKey?: string;
      };
      const result = await triggerRun(env, c.req.param("taskId"), body);
      return c.json(result, result.idempotentReplay ? 200 : 201);
    } catch (err) {
      return handleError(c, err);
    }
  },
);
