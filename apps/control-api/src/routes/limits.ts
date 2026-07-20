import { Hono } from "hono";
import { BETA_LIMITS } from "@stepwise/protocol";

/** Public beta limits (no secrets). Useful for dashboard / docs. */
export const limitsRoutes = new Hono();

limitsRoutes.get("/limits", (c) => c.json({ limits: BETA_LIMITS }));
