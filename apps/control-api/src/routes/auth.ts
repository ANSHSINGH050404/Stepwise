import { Hono } from "hono";
import { prisma } from "@stepwise/db";
import { config } from "../config";
import { HttpError, handleError } from "../lib/errors";
import { toPublicUser } from "../lib/serialize";
import {
  createSession,
  destroySession,
  loadSession,
  setSessionCookie,
  type AppVariables,
} from "../middleware/session";

export const authRoutes = new Hono<{ Variables: AppVariables }>();

authRoutes.use("*", loadSession);

/** Local/dev login — creates or reuses a user, sets session cookie. */
authRoutes.post("/dev-login", async (c) => {
  try {
    const body = (await c.req.json().catch(() => ({}))) as {
      email?: string;
      name?: string;
    };
    const email = (body.email ?? "dev@localhost").trim().toLowerCase();
    const name = (body.name ?? "Dev User").trim() || "Dev User";

    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: { email, name },
      });
    } else if (body.name && user.name !== name) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { name },
      });
    }

    const raw = await createSession(user.id);
    setSessionCookie(c, raw);
    return c.json({ user: toPublicUser(user) });
  } catch (err) {
    return handleError(c, err);
  }
});

authRoutes.get("/me", async (c) => {
  try {
    const user = c.get("user");
    if (!user) {
      throw new HttpError(401, "unauthorized", "Not logged in");
    }
    return c.json({
      user: toPublicUser(user),
      githubOAuthEnabled: config.githubEnabled,
    });
  } catch (err) {
    return handleError(c, err);
  }
});

authRoutes.post("/logout", async (c) => {
  try {
    await destroySession(c);
    return c.json({ ok: true });
  } catch (err) {
    return handleError(c, err);
  }
});

/** Start GitHub OAuth when configured. */
authRoutes.get("/github", async (c) => {
  try {
    if (!config.githubEnabled) {
      throw new HttpError(
        501,
        "github_oauth_disabled",
        "GitHub OAuth is not configured (set GITHUB_CLIENT_ID/SECRET)",
      );
    }
    const state = crypto.randomUUID();
    // Lightweight state cookie for CSRF
    c.header(
      "Set-Cookie",
      `stepwise_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
    );
    const url = new URL("https://github.com/login/oauth/authorize");
    url.searchParams.set("client_id", config.github.clientId);
    url.searchParams.set("redirect_uri", config.github.callbackUrl);
    url.searchParams.set("scope", "read:user user:email");
    url.searchParams.set("state", state);
    return c.redirect(url.toString());
  } catch (err) {
    return handleError(c, err);
  }
});

authRoutes.get("/github/callback", async (c) => {
  try {
    if (!config.githubEnabled) {
      throw new HttpError(
        501,
        "github_oauth_disabled",
        "GitHub OAuth is not configured",
      );
    }

    const code = c.req.query("code");
    const state = c.req.query("state");
    const cookieHeader = c.req.header("cookie") ?? "";
    const stateMatch = cookieHeader.match(/stepwise_oauth_state=([^;]+)/);
    const expected = stateMatch?.[1];

    if (!code || !state || !expected || state !== expected) {
      throw new HttpError(400, "invalid_oauth_state", "Invalid OAuth state");
    }

    const tokenRes = await fetch(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: config.github.clientId,
          client_secret: config.github.clientSecret,
          code,
          redirect_uri: config.github.callbackUrl,
        }),
      },
    );
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
    };
    if (!tokenJson.access_token) {
      throw new HttpError(
        400,
        "oauth_token_failed",
        tokenJson.error ?? "Failed to exchange GitHub code",
      );
    }

    const ghUserRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "stepwise-control-api",
      },
    });
    const ghUser = (await ghUserRes.json()) as {
      id: number;
      login: string;
      name?: string | null;
      email?: string | null;
    };

    let email = ghUser.email ?? null;
    if (!email) {
      const emailsRes = await fetch("https://api.github.com/user/emails", {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "stepwise-control-api",
        },
      });
      if (emailsRes.ok) {
        const emails = (await emailsRes.json()) as Array<{
          email: string;
          primary: boolean;
          verified: boolean;
        }>;
        email =
          emails.find((e) => e.primary && e.verified)?.email ??
          emails.find((e) => e.verified)?.email ??
          null;
      }
    }

    const githubId = String(ghUser.id);
    let user = await prisma.user.findUnique({ where: { githubId } });
    if (!user && email) {
      user = await prisma.user.findUnique({ where: { email } });
      if (user) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            githubId,
            name: user.name ?? ghUser.name ?? ghUser.login,
          },
        });
      }
    }
    if (!user) {
      user = await prisma.user.create({
        data: {
          githubId,
          email,
          name: ghUser.name ?? ghUser.login,
        },
      });
    }

    const raw = await createSession(user.id);
    setSessionCookie(c, raw);
    // Clear oauth state
    c.header(
      "Set-Cookie",
      "stepwise_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
    );

    const dashboard =
      config.corsOrigins[0]?.replace(/\/$/, "") ?? "http://localhost:3200";
    return c.redirect(`${dashboard}/projects`);
  } catch (err) {
    return handleError(c, err);
  }
});
