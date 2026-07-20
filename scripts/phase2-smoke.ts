/**
 * Phase 2 smoke: dev-login → create project → list → rotate keys → logout
 * Usage: bun run scripts/phase2-smoke.ts
 * Requires control-api on PORT (default 4100).
 */

const base = process.env.API_URL ?? "http://localhost:4100";

function cookieJar() {
  let cookie = "";
  return {
    store(res: Response) {
      const raw = res.headers.getSetCookie?.() ?? [];
      // Bun may expose getSetCookie; fallback parse
      const headers = raw.length
        ? raw
        : (() => {
            const single = res.headers.get("set-cookie");
            return single ? [single] : [];
          })();
      for (const h of headers) {
        const part = h.split(";")[0];
        if (!part) continue;
        const [name] = part.split("=");
        // replace existing cookie with same name
        const map = new Map(
          cookie
            .split("; ")
            .filter(Boolean)
            .map((c) => {
              const i = c.indexOf("=");
              return [c.slice(0, i), c.slice(i + 1)] as const;
            }),
        );
        const i = part.indexOf("=");
        map.set(part.slice(0, i), part.slice(i + 1));
        cookie = [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
      }
    },
    header() {
      return cookie ? { Cookie: cookie } : {};
    },
  };
}

const jar = cookieJar();

async function req(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...jar.header(),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  jar.store(res);
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const health = await req("GET", "/health");
assert(health.status === 200 && health.json?.ok, "health failed");

const login = await req("POST", "/auth/dev-login", {
  email: "phase2@test.local",
  name: "Phase2 Tester",
});
assert(login.status === 200 && login.json?.user?.id, `login failed: ${JSON.stringify(login.json)}`);
console.log("login ok", login.json.user.email);

const me = await req("GET", "/auth/me");
assert(me.status === 200 && me.json?.user?.email === "phase2@test.local", "me failed");

const created = await req("POST", "/projects", { name: "Phase2 Demo" });
assert(created.status === 201, `create project failed: ${JSON.stringify(created.json)}`);
assert(created.json.environments?.length === 2, "expected 2 environments");
for (const env of created.json.environments) {
  assert(env.keys?.secretKey?.startsWith("sk_"), "missing secret key once");
  assert(env.keys?.workerToken?.startsWith("wk_"), "missing worker token once");
}
console.log(
  "project created",
  created.json.project.slug,
  "keys-once",
  created.json.environments.map((e: any) => e.name).join(","),
);

const list = await req("GET", "/projects");
assert(list.status === 200 && list.json.projects?.length >= 1, "list failed");
const projectId = created.json.project.id;
const listed = list.json.projects.find((p: any) => p.id === projectId);
assert(listed, "project not in list");
assert(
  !listed.environments?.[0]?.keys,
  "plaintext keys must not appear on list",
);
console.log("list ok — no plaintext keys on list");

const envId = created.json.environments.find((e: any) => e.name === "dev").id;
const rotated = await req(
  "POST",
  `/projects/${projectId}/environments/${envId}/rotate-keys`,
);
assert(rotated.status === 200 && rotated.json.keys?.secretKey, "rotate failed");
assert(
  rotated.json.keys.secretKey !==
    created.json.environments.find((e: any) => e.name === "dev").keys.secretKey,
  "rotate should mint new secret",
);
console.log("rotate ok");

const logout = await req("POST", "/auth/logout");
assert(logout.status === 200, "logout failed");
const me2 = await req("GET", "/auth/me");
assert(me2.status === 401, "should be logged out");
console.log("logout ok");

console.log("\nPhase 2 smoke passed.");
