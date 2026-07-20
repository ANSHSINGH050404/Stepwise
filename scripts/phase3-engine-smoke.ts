/**
 * Phase 3 engine smoke (HTTP only — no SDK).
 * Requires control-api on API_URL (default http://localhost:4100).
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

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// ── setup project + keys ────────────────────────────────────────────
const login = await api("POST", "/auth/dev-login", {
  body: { email: "phase3@test.local", name: "Phase3" },
  cookie: true,
});
assert(login.status === 200, `login ${login.status}`);

const project = await api("POST", "/projects", {
  body: { name: `Engine Smoke ${Date.now()}` },
  cookie: true,
});
assert(project.status === 201, `project ${JSON.stringify(project.json)}`);
const dev = project.json.environments.find((e: any) => e.name === "dev");
const sk: string = dev.keys.secretKey;
const wk: string = dev.keys.workerToken;
console.log("keys ready");

const workerId = `worker-smoke-${Date.now()}`;

// ── register ────────────────────────────────────────────────────────
const reg = await api("POST", "/v1/worker/register", {
  token: wk,
  body: {
    workerId,
    version: "0.0.1",
    tasks: [{ id: "engine-smoke", retry: { maxAttempts: 3, minTimeoutMs: 500 } }],
  },
});
assert(reg.status === 200 && reg.json.ok, `register ${JSON.stringify(reg.json)}`);
console.log("register ok");

// ── path A: steps + sleep + replay ──────────────────────────────────
const trig = await api("POST", "/v1/tasks/engine-smoke/trigger", {
  token: sk,
  body: { payload: { n: 1 }, idempotencyKey: `smoke-a-${Date.now()}` },
});
assert(trig.status === 201, `trigger ${JSON.stringify(trig.json)}`);
const runId: string = trig.json.run.id;
assert(trig.json.run.status === "queued", "expected queued");
console.log("trigger ok", runId);

const claim1 = await api("POST", "/v1/worker/claim", {
  token: wk,
  body: { workerId, max: 1 },
});
assert(claim1.json.runs?.length === 1, `claim1 ${JSON.stringify(claim1.json)}`);
assert(claim1.json.runs[0].attempt === 1, "attempt should be 1");
assert(claim1.json.runs[0].runId === runId, "wrong run claimed");
console.log("claim1 ok attempt", claim1.json.runs[0].attempt);

const cpLoad = await api("POST", `/v1/runs/${runId}/steps/checkpoint`, {
  token: wk,
  body: { workerId, stepId: "load" },
});
assert(cpLoad.json.status === "pending", "load should be pending");

await api("POST", `/v1/runs/${runId}/steps/complete`, {
  token: wk,
  body: { workerId, stepId: "load", output: { userId: 1 } },
});
console.log("step load completed");

const sl = await api("POST", `/v1/runs/${runId}/steps/sleep`, {
  token: wk,
  body: { workerId, stepId: "cooldown", duration: "2s" },
});
assert(sl.json.suspended === true, "sleep should suspend");
console.log("sleep suspended until", sl.json.wakeAt);

let detail = await api("GET", `/v1/runs/${runId}`, { token: sk });
assert(detail.json.run.status === "waiting", "run should be waiting");

// wait for scheduler wake
let status = "waiting";
for (let i = 0; i < 20; i++) {
  await sleep(500);
  detail = await api("GET", `/v1/runs/${runId}`, { token: sk });
  status = detail.json.run.status;
  if (status === "queued") break;
}
assert(status === "queued", `expected wake to queued, got ${status}`);
console.log("scheduler woke run");

const claim2 = await api("POST", "/v1/worker/claim", {
  token: wk,
  body: { workerId, max: 1 },
});
assert(claim2.json.runs?.[0]?.runId === runId, "claim2 missing run");
assert(claim2.json.runs[0].attempt === 1, "resume must keep attempt 1");
console.log("claim2 ok same attempt", claim2.json.runs[0].attempt);

const cpLoad2 = await api("POST", `/v1/runs/${runId}/steps/checkpoint`, {
  token: wk,
  body: { workerId, stepId: "load" },
});
assert(cpLoad2.json.status === "completed", "load must be memoized");
assert(cpLoad2.json.output?.userId === 1, "cached output mismatch");
console.log("replay cache ok", cpLoad2.json.output);

const cpSleep = await api("POST", `/v1/runs/${runId}/steps/checkpoint`, {
  token: wk,
  body: { workerId, stepId: "cooldown" },
});
assert(cpSleep.json.status === "completed", "sleep step memoized");

await api("POST", `/v1/runs/${runId}/steps/complete`, {
  token: wk,
  body: { workerId, stepId: "push", output: { ok: true } },
});

const done = await api("POST", `/v1/runs/${runId}/complete`, {
  token: wk,
  body: { workerId, output: { ok: true } },
});
assert(done.json.status === "completed", `complete ${JSON.stringify(done.json)}`);
console.log("path A completed");

// ── path B: wait token ──────────────────────────────────────────────
const trigB = await api("POST", "/v1/tasks/engine-smoke/trigger", {
  token: sk,
  body: { payload: { path: "wait" } },
});
const runB: string = trigB.json.run.id;

const claimB = await api("POST", "/v1/worker/claim", {
  token: wk,
  body: { workerId, max: 1 },
});
assert(claimB.json.runs?.[0]?.runId === runB, "claim B");

const wait = await api("POST", `/v1/runs/${runB}/steps/wait-for-token`, {
  token: wk,
  body: { workerId, stepId: "approval", timeoutMs: 60_000 },
});
assert(wait.json.suspended && wait.json.token, `wait ${JSON.stringify(wait.json)}`);
const token: string = wait.json.token;
console.log("wait token", token.slice(0, 16) + "…");

detail = await api("GET", `/v1/runs/${runB}`, { token: sk });
assert(detail.json.run.status === "waiting", "B waiting");

const tokDone = await api("POST", `/v1/wait-tokens/${token}/complete`, {
  token: sk,
  body: { output: { approved: true } },
});
assert(tokDone.json.ok && tokDone.json.status === "queued", "token complete");
console.log("token completed → queued");

const claimB2 = await api("POST", "/v1/worker/claim", {
  token: wk,
  body: { workerId, max: 1 },
});
assert(claimB2.json.runs?.[0]?.runId === runB, "claim B2");
assert(claimB2.json.runs[0].attempt === 1, "wait resume keeps attempt");

await api("POST", `/v1/runs/${runB}/complete`, {
  token: wk,
  body: { workerId, output: { approved: true } },
});
detail = await api("GET", `/v1/runs/${runB}`, { token: sk });
assert(detail.json.run.status === "completed", "B completed");
console.log("path B completed");

// ── path C: retry on failure ────────────────────────────────────────
const trigC = await api("POST", "/v1/tasks/engine-smoke/trigger", {
  token: sk,
  body: { payload: { path: "retry" } },
});
const runC: string = trigC.json.run.id;

const claimC = await api("POST", "/v1/worker/claim", {
  token: wk,
  body: { workerId, max: 1 },
});
assert(claimC.json.runs?.[0]?.runId === runC, "claim C");

await api("POST", `/v1/runs/${runC}/steps/complete`, {
  token: wk,
  body: { workerId, stepId: "stable", output: { v: 1 } },
});

const fail = await api("POST", `/v1/runs/${runC}/complete`, {
  token: wk,
  body: {
    workerId,
    error: { message: "boom", nonRetryable: false },
  },
});
assert(fail.json.status === "queued", `retry requeue ${JSON.stringify(fail.json)}`);
assert(fail.json.nextRetryAt, "nextRetryAt set");
console.log("failure requeued until", fail.json.nextRetryAt);

// wait for nextRetryAt
for (let i = 0; i < 20; i++) {
  await sleep(300);
  detail = await api("GET", `/v1/runs/${runC}`, { token: sk });
  if (
    detail.json.run.status === "queued" &&
    (!detail.json.run.nextRetryAt ||
      new Date(detail.json.run.nextRetryAt) <= new Date())
  ) {
    // still queued; try claim
    break;
  }
}
await sleep(600);

const claimC2 = await api("POST", "/v1/worker/claim", {
  token: wk,
  body: { workerId, max: 1 },
});
assert(claimC2.json.runs?.[0]?.runId === runC, `claim C2 ${JSON.stringify(claimC2.json)}`);
assert(claimC2.json.runs[0].attempt === 2, `attempt should be 2 got ${claimC2.json.runs[0].attempt}`);

const memo = await api("POST", `/v1/runs/${runC}/steps/checkpoint`, {
  token: wk,
  body: { workerId, stepId: "stable" },
});
assert(memo.json.status === "completed" && memo.json.output?.v === 1, "memo after retry");

await api("POST", `/v1/runs/${runC}/complete`, {
  token: wk,
  body: { workerId, output: { recovered: true } },
});
detail = await api("GET", `/v1/runs/${runC}`, { token: sk });
assert(detail.json.run.status === "completed", "C completed");
console.log("path C retry ok");

// ── idempotency ─────────────────────────────────────────────────────
const idem = `idem-${Date.now()}`;
const t1 = await api("POST", "/v1/tasks/engine-smoke/trigger", {
  token: sk,
  body: { payload: {}, idempotencyKey: idem },
});
const t2 = await api("POST", "/v1/tasks/engine-smoke/trigger", {
  token: sk,
  body: { payload: {}, idempotencyKey: idem },
});
assert(t1.json.run.id === t2.json.run.id, "idempotency same run");
assert(t2.json.idempotentReplay === true, "second is replay");
console.log("idempotency ok");

console.log("\nPhase 3 engine smoke passed.");
