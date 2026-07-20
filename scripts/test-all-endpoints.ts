/**
 * Exercise every control-api endpoint (success + key negative cases).
 * Requires API on API_URL (default http://localhost:4100).
 *
 *   bun run scripts/test-all-endpoints.ts
 */
const base = process.env.API_URL ?? "http://localhost:4100";

type Result = { name: string; ok: boolean; detail: string };

const results: Result[] = [];
let failed = 0;

function pass(name: string, detail = "ok") {
  results.push({ name, ok: true, detail });
  console.log(`  ✓ ${name}${detail !== "ok" ? ` — ${detail}` : ""}`);
}

function fail(name: string, detail: string) {
  failed += 1;
  results.push({ name, ok: false, detail });
  console.log(`  ✗ ${name} — ${detail}`);
}

function assert(name: string, cond: unknown, detail: string) {
  if (cond) pass(name, detail);
  else fail(name, detail);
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
    clear() {
      cookie = "";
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
  opts?: {
    body?: unknown;
    token?: string;
    cookie?: boolean;
    raw?: boolean;
  },
): Promise<{ status: number; json: any; headers: Headers }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (opts?.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts?.cookie) Object.assign(headers, jar.header());

  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: "manual",
  });
  if (opts?.cookie) jar.store(res);
  let json: any = null;
  const text = await res.text();
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { _raw: text };
  }
  return { status: res.status, json, headers: res.headers };
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

console.log(`\nTesting all endpoints against ${base}\n`);

// ═══════════════════════════════════════════════════════════════════
// Public
// ═══════════════════════════════════════════════════════════════════
console.log("── Public ──");
{
  const r = await req("GET", "/health");
  assert(
    "GET /health",
    r.status === 200 && r.json?.ok === true,
    `${r.status} ${JSON.stringify(r.json)}`,
  );
}
{
  const r = await req("GET", "/limits");
  assert(
    "GET /limits",
    r.status === 200 && r.json?.limits?.maxProjectsPerUser === 3,
    `${r.status}`,
  );
}
{
  const r = await req("GET", "/no-such-route");
  assert(
    "GET unknown → 404",
    r.status === 404 && r.json?.error?.code === "not_found",
    `${r.status}`,
  );
}

// ═══════════════════════════════════════════════════════════════════
// Auth
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Auth ──");
{
  const r = await req("GET", "/auth/me", { cookie: true });
  assert(
    "GET /auth/me (unauthenticated)",
    r.status === 401,
    `${r.status}`,
  );
}
{
  const r = await req("POST", "/auth/dev-login", {
    cookie: true,
    body: {
      email: `all-ep-${Date.now()}@test.local`,
      name: "Endpoint Tester",
    },
  });
  assert(
    "POST /auth/dev-login",
    r.status === 200 && r.json?.user?.id,
    `${r.status}`,
  );
}
{
  const r = await req("GET", "/auth/me", { cookie: true });
  assert(
    "GET /auth/me (authenticated)",
    r.status === 200 && r.json?.user?.email,
    `${r.status} ${r.json?.user?.email}`,
  );
}
{
  // GitHub may be disabled → 501, or redirect 302
  const r = await req("GET", "/auth/github");
  assert(
    "GET /auth/github",
    r.status === 501 || r.status === 302 || r.status === 301,
    `${r.status}`,
  );
}
{
  // callback without code should error when oauth disabled or invalid state
  const r = await req("GET", "/auth/github/callback");
  assert(
    "GET /auth/github/callback (no code)",
    r.status === 400 || r.status === 501,
    `${r.status}`,
  );
}

// ═══════════════════════════════════════════════════════════════════
// Projects (session)
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Projects (session) ──");
let projectId = "";
let envDevId = "";
let envProdId = "";
let sk = "";
let wk = "";

{
  const r = await req("GET", "/projects", { cookie: true });
  assert(
    "GET /projects",
    r.status === 200 && Array.isArray(r.json?.projects),
    `${r.status} count=${r.json?.projects?.length}`,
  );
}
{
  const r = await req("POST", "/projects", {
    cookie: true,
    body: {},
  });
  assert(
    "POST /projects (missing name)",
    r.status === 400,
    `${r.status}`,
  );
}
{
  const r = await req("POST", "/projects", {
    cookie: true,
    body: { name: `AllEndpoints ${Date.now()}` },
  });
  assert(
    "POST /projects",
    r.status === 201 &&
      r.json?.project?.id &&
      r.json?.environments?.length === 2,
    `${r.status}`,
  );
  if (r.status === 201) {
    projectId = r.json.project.id;
    const dev = r.json.environments.find((e: any) => e.name === "dev");
    const prod = r.json.environments.find((e: any) => e.name === "prod");
    envDevId = dev.id;
    envProdId = prod.id;
    sk = dev.keys.secretKey;
    wk = dev.keys.workerToken;
  }
}
{
  const r = await req("GET", `/projects/${projectId}`, { cookie: true });
  assert(
    "GET /projects/:projectId",
    r.status === 200 && r.json?.project?.id === projectId,
    `${r.status}`,
  );
}
{
  const r = await req("GET", `/projects/does-not-exist`, { cookie: true });
  assert("GET /projects/:id (404)", r.status === 404, `${r.status}`);
}
{
  const r = await req("GET", `/projects/${projectId}/environments`, {
    cookie: true,
  });
  assert(
    "GET /projects/:id/environments",
    r.status === 200 && r.json?.environments?.length === 2,
    `${r.status}`,
  );
}
{
  const r = await req(
    "POST",
    `/projects/${projectId}/environments/${envProdId}/rotate-keys`,
    { cookie: true },
  );
  assert(
    "POST .../rotate-keys",
    r.status === 200 &&
      r.json?.keys?.secretKey?.startsWith("sk_") &&
      r.json?.keys?.workerToken?.startsWith("wk_"),
    `${r.status}`,
  );
}

// ═══════════════════════════════════════════════════════════════════
// Auth negatives for machine/worker
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Credential guards ──");
{
  const r = await req("POST", "/v1/tasks/x/trigger", { body: {} });
  assert("Machine API no token → 401", r.status === 401, `${r.status}`);
}
{
  const r = await req("POST", "/v1/tasks/x/trigger", {
    token: wk,
    body: {},
  });
  assert(
    "Machine API with wk_ → 401 wrong_credential",
    r.status === 401 && r.json?.error?.code === "wrong_credential",
    `${r.status} ${r.json?.error?.code}`,
  );
}
{
  const r = await req("POST", "/v1/worker/register", {
    token: sk,
    body: { workerId: "x", tasks: [{ id: "t" }] },
  });
  assert(
    "Worker API with sk_ → 401 wrong_credential",
    r.status === 401 && r.json?.error?.code === "wrong_credential",
    `${r.status} ${r.json?.error?.code}`,
  );
}
{
  const r = await req("POST", "/v1/tasks/x/trigger", {
    token: "sk_dev_invalid",
    body: {},
  });
  assert("Invalid sk_ → 401", r.status === 401, `${r.status}`);
}

// ═══════════════════════════════════════════════════════════════════
// Worker protocol
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Worker API ──");
const workerId = `test-wkr-${Date.now()}`;

{
  const r = await req("POST", "/v1/worker/register", {
    token: wk,
    body: {
      workerId,
      version: "0.0.1-test",
      tasks: [
        { id: "endpoint-test", retry: { maxAttempts: 3, minTimeoutMs: 200 } },
        { id: "endpoint-wait" },
      ],
    },
  });
  assert(
    "POST /v1/worker/register",
    r.status === 200 && r.json?.ok && r.json?.sessionId,
    `${r.status}`,
  );
}
{
  const r = await req("POST", "/v1/worker/register", {
    token: wk,
    body: { workerId: "bad" },
  });
  assert(
    "POST /v1/worker/register (missing tasks)",
    r.status === 400,
    `${r.status}`,
  );
}
{
  const r = await req("POST", "/v1/worker/heartbeat", {
    token: wk,
    body: { workerId },
  });
  assert(
    "POST /v1/worker/heartbeat",
    r.status === 200 && r.json?.ok,
    `${r.status}`,
  );
}
{
  const r = await req("POST", "/v1/worker/heartbeat", {
    token: wk,
    body: { workerId: "never-registered" },
  });
  assert(
    "POST /v1/worker/heartbeat (unknown)",
    r.status === 404,
    `${r.status}`,
  );
}
{
  const r = await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 1 },
  });
  assert(
    "POST /v1/worker/claim (empty queue)",
    r.status === 200 && Array.isArray(r.json?.runs) && r.json.runs.length === 0,
    `${r.status} n=${r.json?.runs?.length}`,
  );
}

// ═══════════════════════════════════════════════════════════════════
// Machine API — trigger / list / get
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Machine API ──");
let runId = "";
const idem = `idem-all-${Date.now()}`;

{
  const r = await req("POST", "/v1/tasks/endpoint-test/trigger", {
    token: sk,
    body: { payload: { hello: true }, idempotencyKey: idem },
  });
  assert(
    "POST /v1/tasks/:taskId/trigger",
    r.status === 201 && r.json?.run?.status === "queued",
    `${r.status}`,
  );
  runId = r.json?.run?.id ?? "";
}
{
  const r = await req("POST", "/v1/tasks/endpoint-test/trigger", {
    token: sk,
    body: { payload: { hello: true }, idempotencyKey: idem },
  });
  assert(
    "POST trigger (idempotent replay)",
    r.status === 200 &&
      r.json?.idempotentReplay === true &&
      r.json?.run?.id === runId,
    `${r.status}`,
  );
}
{
  const huge = "x".repeat(300 * 1024);
  const r = await req("POST", "/v1/tasks/endpoint-test/trigger", {
    token: sk,
    body: { payload: { huge } },
  });
  assert("POST trigger (payload too large)", r.status === 413, `${r.status}`);
}
{
  const r = await req("GET", "/v1/runs?limit=10", { token: sk });
  assert(
    "GET /v1/runs",
    r.status === 200 &&
      Array.isArray(r.json?.runs) &&
      r.json.runs.some((x: any) => x.id === runId),
    `${r.status}`,
  );
}
{
  const r = await req("GET", `/v1/runs/${runId}`, { token: sk });
  assert(
    "GET /v1/runs/:runId",
    r.status === 200 && r.json?.run?.id === runId,
    `${r.status}`,
  );
}
{
  const r = await req("GET", "/v1/runs/does-not-exist", { token: sk });
  assert("GET /v1/runs/:runId (404)", r.status === 404, `${r.status}`);
}

// ═══════════════════════════════════════════════════════════════════
// Dashboard session runs
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Dashboard session runs ──");
{
  const r = await req(
    "POST",
    `/projects/${projectId}/environments/${envDevId}/tasks/endpoint-test/trigger`,
    { cookie: true, body: { payload: { via: "session" } } },
  );
  assert(
    "POST session trigger",
    r.status === 201 && r.json?.run?.id,
    `${r.status}`,
  );
}
{
  const r = await req(
    "GET",
    `/projects/${projectId}/environments/${envDevId}/runs?limit=20`,
    { cookie: true },
  );
  assert(
    "GET session list runs",
    r.status === 200 && r.json?.runs?.length >= 1,
    `${r.status} n=${r.json?.runs?.length}`,
  );
}
{
  const r = await req(
    "GET",
    `/projects/${projectId}/environments/${envDevId}/runs/${runId}`,
    { cookie: true },
  );
  assert(
    "GET session run detail",
    r.status === 200 && r.json?.run?.id === runId,
    `${r.status}`,
  );
}

// ═══════════════════════════════════════════════════════════════════
// Claim + steps + complete
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Steps + run complete ──");
{
  const r = await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 5 },
  });
  assert(
    "POST /v1/worker/claim (with work)",
    r.status === 200 && r.json?.runs?.length >= 1,
    `${r.status} n=${r.json?.runs?.length}`,
  );
  // Prefer the first claimed for step tests
  if (r.json?.runs?.[0]) {
    runId = r.json.runs[0].runId;
  }
}
{
  const r = await req("POST", `/v1/runs/${runId}/steps/checkpoint`, {
    token: wk,
    body: { workerId, stepId: "load" },
  });
  assert(
    "POST .../steps/checkpoint (pending)",
    r.status === 200 && r.json?.status === "pending",
    `${r.status} ${r.json?.status}`,
  );
}
{
  const r = await req("POST", `/v1/runs/${runId}/steps/complete`, {
    token: wk,
    body: { workerId, stepId: "load", output: { userId: 42 } },
  });
  assert(
    "POST .../steps/complete",
    r.status === 200 && r.json?.ok,
    `${r.status}`,
  );
}
{
  const r = await req("POST", `/v1/runs/${runId}/steps/checkpoint`, {
    token: wk,
    body: { workerId, stepId: "load" },
  });
  assert(
    "POST .../steps/checkpoint (cached)",
    r.status === 200 &&
      r.json?.status === "completed" &&
      r.json?.output?.userId === 42,
    `${r.status}`,
  );
}
{
  const r = await req("POST", `/v1/runs/${runId}/steps/sleep`, {
    token: wk,
    body: { workerId, stepId: "nap", duration: "1s" },
  });
  assert(
    "POST .../steps/sleep",
    r.status === 200 && r.json?.suspended === true && r.json?.wakeAt,
    `${r.status}`,
  );
}
{
  const r = await req("GET", `/v1/runs/${runId}`, { token: sk });
  assert(
    "Run status waiting after sleep",
    r.status === 200 && r.json?.run?.status === "waiting",
    `${r.json?.run?.status}`,
  );
}

// Wait for scheduler wake
{
  let woke = false;
  for (let i = 0; i < 15; i++) {
    await sleep(400);
    const r = await req("GET", `/v1/runs/${runId}`, { token: sk });
    if (r.json?.run?.status === "queued") {
      woke = true;
      break;
    }
  }
  assert("Scheduler wake sleep → queued", woke, woke ? "woke" : "still waiting");
}

// Reclaim and finish
{
  const r = await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 5 },
  });
  const hit = r.json?.runs?.find((x: any) => x.runId === runId);
  assert(
    "Claim after wake (same attempt)",
    !!hit && hit.attempt === 1,
    hit ? `attempt=${hit.attempt}` : `claimed=${JSON.stringify(r.json?.runs)}`,
  );
}
{
  const r = await req("POST", `/v1/runs/${runId}/complete`, {
    token: wk,
    body: { workerId, output: { done: true } },
  });
  assert(
    "POST /v1/runs/:runId/complete (success)",
    r.status === 200 && r.json?.status === "completed",
    `${r.status} ${r.json?.status}`,
  );
}

// ═══════════════════════════════════════════════════════════════════
// Wait token complete + fail
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Wait tokens ──");
let waitRunId = "";
let waitToken = "";

{
  const r = await req("POST", "/v1/tasks/endpoint-wait/trigger", {
    token: sk,
    body: { payload: { path: "wait" } },
  });
  waitRunId = r.json?.run?.id;
  assert("Trigger wait-task", r.status === 201, `${r.status}`);
}
{
  const r = await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 1 },
  });
  assert(
    "Claim wait-task",
    r.json?.runs?.[0]?.runId === waitRunId,
    `${r.json?.runs?.[0]?.runId}`,
  );
}
{
  const r = await req("POST", `/v1/runs/${waitRunId}/steps/wait-for-token`, {
    token: wk,
    body: { workerId, stepId: "approval", timeoutMs: 60_000 },
  });
  waitToken = r.json?.token;
  assert(
    "POST .../steps/wait-for-token",
    r.status === 200 && r.json?.suspended && waitToken,
    `${r.status}`,
  );
}
{
  const r = await req("POST", `/v1/wait-tokens/${waitToken}/complete`, {
    token: sk,
    body: { output: { approved: true } },
  });
  assert(
    "POST /v1/wait-tokens/:token/complete",
    r.status === 200 && r.json?.ok && r.json?.status === "queued",
    `${r.status} ${r.json?.status}`,
  );
}
{
  // reclaim and complete run
  await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 1 },
  });
  const r = await req("POST", `/v1/runs/${waitRunId}/complete`, {
    token: wk,
    body: { workerId, output: { approved: true } },
  });
  assert(
    "Complete run after token",
    r.status === 200 && r.json?.status === "completed",
    `${r.status}`,
  );
}

// Fail path for wait token
{
  const trig = await req("POST", "/v1/tasks/endpoint-wait/trigger", {
    token: sk,
    body: { payload: { path: "fail-token" } },
  });
  const rid = trig.json?.run?.id;
  await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 1 },
  });
  const w = await req("POST", `/v1/runs/${rid}/steps/wait-for-token`, {
    token: wk,
    body: { workerId, stepId: "deny", timeoutMs: 60_000 },
  });
  const tok = w.json?.token;
  const r = await req("POST", `/v1/wait-tokens/${tok}/fail`, {
    token: sk,
    body: { error: { message: "rejected", nonRetryable: true } },
  });
  assert(
    "POST /v1/wait-tokens/:token/fail",
    r.status === 200 && r.json?.status === "failed",
    `${r.status} ${r.json?.status}`,
  );
}
{
  const r = await req("POST", "/v1/wait-tokens/wt_does_not_exist/complete", {
    token: sk,
    body: {},
  });
  assert("Wait token complete 404", r.status === 404, `${r.status}`);
}

// ═══════════════════════════════════════════════════════════════════
// Run complete with failure + retry
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Failure / retry ──");
{
  const trig = await req("POST", "/v1/tasks/endpoint-test/trigger", {
    token: sk,
    body: { payload: { path: "retry" } },
  });
  const rid = trig.json?.run?.id;
  await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 1 },
  });
  await req("POST", `/v1/runs/${rid}/steps/complete`, {
    token: wk,
    body: { workerId, stepId: "stable", output: { v: 1 } },
  });
  const failR = await req("POST", `/v1/runs/${rid}/complete`, {
    token: wk,
    body: {
      workerId,
      error: { message: "transient", nonRetryable: false },
    },
  });
  assert(
    "POST complete (retryable fail → queued)",
    failR.status === 200 &&
      failR.json?.status === "queued" &&
      failR.json?.nextRetryAt,
    `${failR.status} ${failR.json?.status}`,
  );

  await sleep(500);
  const claim = await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 1 },
  });
  const hit = claim.json?.runs?.find((x: any) => x.runId === rid);
  assert(
    "Claim after retry (attempt 2)",
    !!hit && hit.attempt === 2,
    hit ? `attempt=${hit.attempt}` : "not claimed yet",
  );
  if (hit) {
    const memo = await req("POST", `/v1/runs/${rid}/steps/checkpoint`, {
      token: wk,
      body: { workerId, stepId: "stable" },
    });
    assert(
      "Memoized step after retry",
      memo.json?.status === "completed" && memo.json?.output?.v === 1,
      `${memo.json?.status}`,
    );
    await req("POST", `/v1/runs/${rid}/complete`, {
      token: wk,
      body: { workerId, output: { recovered: true } },
    });
  }
}
{
  const trig = await req("POST", "/v1/tasks/endpoint-test/trigger", {
    token: sk,
    body: { payload: { path: "nonretry" } },
  });
  const rid = trig.json?.run?.id;
  await req("POST", "/v1/worker/claim", {
    token: wk,
    body: { workerId, max: 1 },
  });
  const r = await req("POST", `/v1/runs/${rid}/complete`, {
    token: wk,
    body: {
      workerId,
      error: { message: "fatal", nonRetryable: true },
    },
  });
  assert(
    "POST complete (non-retryable → failed)",
    r.status === 200 && r.json?.status === "failed",
    `${r.status} ${r.json?.status}`,
  );
}

// ═══════════════════════════════════════════════════════════════════
// Logout
// ═══════════════════════════════════════════════════════════════════
console.log("\n── Logout ──");
{
  const r = await req("POST", "/auth/logout", { cookie: true });
  assert("POST /auth/logout", r.status === 200 && r.json?.ok, `${r.status}`);
}
{
  const r = await req("GET", "/auth/me", { cookie: true });
  assert("GET /auth/me after logout", r.status === 401, `${r.status}`);
}
{
  const r = await req("GET", "/projects", { cookie: true });
  assert("GET /projects after logout", r.status === 401, `${r.status}`);
}

// ═══════════════════════════════════════════════════════════════════
// Summary
// ═══════════════════════════════════════════════════════════════════
console.log("\n══════════════════════════════════════");
const passed = results.filter((r) => r.ok).length;
const total = results.length;
console.log(`Results: ${passed}/${total} passed`);
if (failed > 0) {
  console.log("\nFailures:");
  for (const r of results.filter((x) => !x.ok)) {
    console.log(`  - ${r.name}: ${r.detail}`);
  }
  process.exit(1);
}
console.log("All endpoint tests passed.\n");
