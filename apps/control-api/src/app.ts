import { Hono } from "hono";
import { cors } from "hono/cors";
import { config } from "./config";
import { handleError, HttpError } from "./lib/errors";
import { authRoutes } from "./routes/auth";
import { projectRoutes } from "./routes/projects";
import { dashboardRunRoutes } from "./routes/dashboard-runs";
import { v1Routes } from "./routes/v1";
import { limitsRoutes } from "./routes/limits";
import type { AppVariables } from "./middleware/session";

export function createApp() {
  const app = new Hono<{ Variables: AppVariables }>();

  app.use(
    "*",
    cors({
      origin: (origin) => {
        if (!origin) return config.corsOrigins[0] ?? "http://localhost:3200";
        return config.corsOrigins.includes(origin) ? origin : "";
      },
      credentials: true,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
    }),
  );

  app.get("/health", (c) =>
    c.json({
      ok: true,
      service: "control-api",
      version: "0.0.1",
      phase: 6,
    }),
  );

  app.route("/", limitsRoutes);
  app.route("/auth", authRoutes);
  app.route("/projects", projectRoutes);
  // Session-auth runs/trigger for dashboard (mounted under /projects)
  app.route("/projects", dashboardRunRoutes);
  // Machine (sk_) + worker (wk_) protocol
  app.route("/v1", v1Routes);

  app.notFound((c) =>
    c.json({ error: { code: "not_found", message: "Not found" } }, 404),
  );

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return handleError(c, err);
    }
    return handleError(c, err);
  });

  return app;
}

export type ControlApp = ReturnType<typeof createApp>;
