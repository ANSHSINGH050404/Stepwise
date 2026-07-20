import { createMiddleware } from "hono/factory";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { prisma } from "@stepwise/db";
import type { User } from "@stepwise/db";
import { config } from "../config";
import { randomToken, sha256 } from "../lib/crypto";
import { HttpError } from "../lib/errors";

export type AppVariables = {
  user: User | null;
};

export const loadSession = createMiddleware<{ Variables: AppVariables }>(
  async (c, next) => {
    c.set("user", null);
    const raw = getCookie(c, config.sessionCookieName);
    if (!raw) {
      await next();
      return;
    }

    const tokenHash = sha256(raw);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session || session.expiresAt < new Date()) {
      if (session) {
        await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      }
      deleteCookie(c, config.sessionCookieName, { path: "/" });
      await next();
      return;
    }

    c.set("user", session.user);
    await next();
  },
);

export const requireUser = createMiddleware<{ Variables: AppVariables }>(
  async (c, next) => {
    const user = c.get("user");
    if (!user) {
      throw new HttpError(401, "unauthorized", "Authentication required");
    }
    await next();
  },
);

export async function createSession(userId: string): Promise<string> {
  const raw = randomToken(32);
  const tokenHash = sha256(raw);
  const expiresAt = new Date(Date.now() + config.sessionTtlMs);
  await prisma.session.create({
    data: { userId, tokenHash, expiresAt },
  });
  return raw;
}

export function setSessionCookie(
  c: Parameters<typeof setCookie>[0],
  rawToken: string,
) {
  const maxAge = Math.floor(config.sessionTtlMs / 1000);
  setCookie(c, config.sessionCookieName, rawToken, {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: process.env.NODE_ENV === "production",
    maxAge,
  });
}

export async function destroySession(
  c: Parameters<typeof getCookie>[0],
): Promise<void> {
  const raw = getCookie(c, config.sessionCookieName);
  if (raw) {
    await prisma.session
      .deleteMany({ where: { tokenHash: sha256(raw) } })
      .catch(() => {});
  }
  deleteCookie(c, config.sessionCookieName, { path: "/" });
}
