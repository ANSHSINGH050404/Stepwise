/**
 * Unified happy-path smoke (API-level, no long sleeps).
 * Requires control-api on API_URL (default http://localhost:4100).
 *
 * Covers: health → limits → login → project → register → trigger →
 * claim → steps → complete → idempotency.
 */
const base = process.env.API_URL ?? "http://localhost:4100";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function cookieJar() {
  let cookie = "";
  return {
    store(res: Response) {
      const raw =
        typeof res.headers.getSetCookie === "function"
          ? res.headers.getSetCookie()
          : [];
      const headers =
        raw.length > 0
          ? raw
          : (() => {
              const single = res.headers.get("set-cookie");
              return single ? [single] : [];
            })();
      for (const h of headers) {
        const part = h.split(";")[0];
        if (!part) continue;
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

async function api(
  method: string,
  path: string,
  opts?: { body?: unknown; token?: string; cookie?: boolean },
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (opts?.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts?.cookie) Object.assign(headers, jar.header());
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (opts?.cookie) jar.store(res);
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

console.log("smoke against", base);

const health = await api("GET", "/health");
assert(health.status === 200 && health.json?.ok, "health");

const limits = await api("GET", "/limits");
assert(
  limits.status === 200 && limits.json?.limits?.maxProjectsPerUser === 3,
  "limits",
);

const login = await api("POST", "/auth/dev-login", {
  cookie: true,
  body: { email: `smoke-${Date.now()}@test.local`, name: "Smoke" },
});
assert(login.status === 200, "login");

const project = await api("POST", "/projects", {
  cookie: true,
  body: { name: `Smoke ${Date.now()}` },
});
assert(project.status === 201, `project ${JSON.stringify(project.json)}`);
const dev = project.json.environments.find((e: { name: string }) => e.name === "dev");
const sk: string = dev.keys.secretKey;
const wk: string = dev.keys.workerToken;

const workerId = `smoke-wkr-${Date.now()}`;
const reg = await api("POST", "/v1/worker/register", {
  token: wk,
  body: {
    workerId,
    version: "0.0.1",
    tasks: [{ id: "smoke-task", retry: { maxAttempts: 2 } }],
  },
});
assert(reg.status === 200 && reg.json.ok, "register");

const trig = await api("POST", "/v1/tasks/smoke-task/trigger", {
  token: sk,
  body: { payload: { n: 1 }, idempotencyKey: `smoke-${Date.now()}` },
});
assert(trig.status === 201, "trigger");
const runId: string = trig.json.run.id;

const claim = await api("POST", "/v1/worker/claim", {
  token: wk,
  body: { workerId, max: 1 },
});
assert(claim.json.runs?.[0]?.runId === runId, "claim");
assert(claim.json.runs[0].attempt === 1, "attempt");

await api("POST", `/v1/runs/${runId}/steps/checkpoint`, {
  token: wk,
  body: { workerId, stepId: "work" },
});
await api("POST", `/v1/runs/${runId}/steps/complete`, {
  token: wk,
  body: { workerId, stepId: "work", output: { ok: true } },
});

const done = await api("POST", `/v1/runs/${runId}/complete`, {
  token: wk,
  body: { workerId, output: { ok: true } },
});
assert(done.json.status === "completed", "complete");

const detail = await api("GET", `/v1/runs/${runId}`, { token: sk });
assert(detail.json.run.status === "completed", "get run");
assert(detail.json.run.steps?.length >= 1, "steps present");

// oversized payload rejected
const huge = "x".repeat(300 * 1024);
const big = await api("POST", "/v1/tasks/smoke-task/trigger", {
  token: sk,
  body: { payload: { huge } },
});
assert(big.status === 413, `expected 413 got ${big.status}`);

// project limit (create until 403)
let hitLimit = false;
for (let i = 0; i < 5; i++) {
  const p = await api("POST", "/projects", {
    cookie: true,
    body: { name: `Extra ${Date.now()}-${i}` },
  });
  if (p.status === 403 && p.json?.error?.code === "project_limit") {
    hitLimit = true;
    break;
  }
  assert(p.status === 201, `extra project ${p.status}`);
}
assert(hitLimit, "expected project_limit");

console.log("smoke passed.");
