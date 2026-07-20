import { createMiddleware } from "hono/factory";
import { prisma, type Environment } from "@stepwise/db";
import { sha256 } from "../lib/crypto";
import { HttpError } from "../lib/errors";

export type KeyAuthVariables = {
  environment: Environment;
  authKind: "secret_key" | "worker_token";
};

function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m?.[1]?.trim() || null;
}

async function resolveEnv(
  raw: string,
  kind: "secret_key" | "worker_token",
): Promise<Environment> {
  const hash = sha256(raw);
  const env =
    kind === "secret_key"
      ? await prisma.environment.findFirst({ where: { secretKeyHash: hash } })
      : await prisma.environment.findFirst({ where: { workerTokenHash: hash } });

  if (!env) {
    throw new HttpError(401, "invalid_api_key", "Invalid or unknown API key");
  }

  // Guard against using the wrong credential family if prefixes collide (shouldn't).
  if (kind === "secret_key" && !raw.startsWith("sk_")) {
    throw new HttpError(401, "invalid_api_key", "Expected secret key (sk_…)");
  }
  if (kind === "worker_token" && !raw.startsWith("wk_")) {
    throw new HttpError(401, "invalid_api_key", "Expected worker token (wk_…)");
  }

  return env;
}

export const requireSecretKey = createMiddleware<{
  Variables: KeyAuthVariables;
}>(async (c, next) => {
  const raw = bearerToken(c.req.header("authorization"));
  if (!raw) {
    throw new HttpError(401, "unauthorized", "Missing Bearer secret key");
  }
  if (!raw.startsWith("sk_")) {
    throw new HttpError(
      401,
      "wrong_credential",
      "Machine API requires secret key (sk_…), not worker token",
    );
  }
  const environment = await resolveEnv(raw, "secret_key");
  c.set("environment", environment);
  c.set("authKind", "secret_key");
  await next();
});

export const requireWorkerToken = createMiddleware<{
  Variables: KeyAuthVariables;
}>(async (c, next) => {
  const raw = bearerToken(c.req.header("authorization"));
  if (!raw) {
    throw new HttpError(401, "unauthorized", "Missing Bearer worker token");
  }
  if (!raw.startsWith("wk_")) {
    throw new HttpError(
      401,
      "wrong_credential",
      "Worker API requires worker token (wk_…), not secret key",
    );
  }
  const environment = await resolveEnv(raw, "worker_token");
  c.set("environment", environment);
  c.set("authKind", "worker_token");
  await next();
});
