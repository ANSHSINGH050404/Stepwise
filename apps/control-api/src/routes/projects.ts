import { Hono } from "hono";
import { handleError, HttpError } from "../lib/errors";
import {
  loadSession,
  requireUser,
  type AppVariables,
} from "../middleware/session";
import {
  createProjectForUser,
  getProjectForUser,
  listProjectsForUser,
  rotateEnvironmentKeys,
} from "../services/projects";

export const projectRoutes = new Hono<{ Variables: AppVariables }>();

projectRoutes.use("*", loadSession, requireUser);

projectRoutes.get("/", async (c) => {
  try {
    const user = c.get("user")!;
    const projects = await listProjectsForUser(user.id);
    return c.json({ projects });
  } catch (err) {
    return handleError(c, err);
  }
});

projectRoutes.post("/", async (c) => {
  try {
    const user = c.get("user")!;
    const body = (await c.req.json().catch(() => ({}))) as { name?: string };
    if (!body.name || typeof body.name !== "string") {
      throw new HttpError(400, "invalid_body", "Field `name` is required");
    }
    const created = await createProjectForUser(user.id, body.name);
    return c.json(created, 201);
  } catch (err) {
    return handleError(c, err);
  }
});

projectRoutes.get("/:projectId", async (c) => {
  try {
    const user = c.get("user")!;
    const project = await getProjectForUser(user.id, c.req.param("projectId"));
    return c.json({ project });
  } catch (err) {
    return handleError(c, err);
  }
});

projectRoutes.get("/:projectId/environments", async (c) => {
  try {
    const user = c.get("user")!;
    const project = await getProjectForUser(user.id, c.req.param("projectId"));
    return c.json({ environments: project.environments });
  } catch (err) {
    return handleError(c, err);
  }
});

projectRoutes.post(
  "/:projectId/environments/:environmentId/rotate-keys",
  async (c) => {
    try {
      const user = c.get("user")!;
      const result = await rotateEnvironmentKeys(
        user.id,
        c.req.param("projectId"),
        c.req.param("environmentId"),
      );
      return c.json(result);
    } catch (err) {
      return handleError(c, err);
    }
  },
);
