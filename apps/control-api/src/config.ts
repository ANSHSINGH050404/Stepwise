function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) {
    throw new Error(`Missing required env: ${name}`);
  }
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 4100),
  databaseUrl: required(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/stepwise?schema=public",
  ),
  sessionSecret: required("SESSION_SECRET", "dev-session-secret-change-me"),
  sessionCookieName: "stepwise_session",
  /** Session TTL: 30 days */
  sessionTtlMs: 30 * 24 * 60 * 60 * 1000,
  corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:3200")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  github: {
    clientId: process.env.GITHUB_CLIENT_ID ?? "",
    clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
    callbackUrl:
      process.env.GITHUB_CALLBACK_URL ??
      "http://localhost:4100/auth/github/callback",
  },
  get githubEnabled() {
    return Boolean(this.github.clientId && this.github.clientSecret);
  },
} as const;
