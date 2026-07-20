/**
 * Phase 4 e2e: real SDK worker + StepwiseClient against control-api.
 *
 * Requires API on :4100. Starts an in-process worker, triggers hello-world
 * and needs-approval, completes wait token, asserts outputs.
 */
import { StepwiseClient } from "../packages/sdk/src/index.ts";
import { StepwiseWorker } from "../packages/worker/src/index.ts";
import { allTasks } from "../examples/basic/src/tasks.ts";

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

async function session(method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...jar.header(),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  jar.store(res);
  return { status: res.status, json: await res.json() };
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// Setup project
await session("POST", "/auth/dev-login", {
  email: "phase4@test.local",
  name: "Phase4",
});
const created = await session("POST", "/projects", {
  name: `Phase4 E2E ${Date.now()}`,
});
assert(created.status === 201, `project ${JSON.stringify(created.json)}`);
const dev = created.json.environments.find((e: { name: string }) => e.name === "dev");
const sk: string = dev.keys.secretKey;
const wk: string = dev.keys.workerToken;

const client = new StepwiseClient({ baseUrl: base, secretKey: sk });

const worker = new StepwiseWorker({
  baseUrl: base,
  workerToken: wk,
  tasks: allTasks,
  maxConcurrent: 2,
  pollIntervalMs: 500,
  heartbeatIntervalMs: 10_000,
  workerId: `e2e-${Date.now()}`,
});
await worker.start();
console.log("worker started", worker.id);

try {
  // ── hello-world (includes 2s sleep) ─────────────────────────────
  const trig = await client.trigger("hello-world", {
    payload: { name: "Stepwise" },
  });
  const runId = trig.run.id;
  console.log("triggered hello-world", runId);

  let run = trig.run;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const d = await client.getRun(runId);
    run = d.run;
    if (run.status === "completed" || run.status === "failed") break;
  }
  assert(run.status === "completed", `hello status ${run.status} ${JSON.stringify(run.error)}`);
  assert(
    (run.output as { message?: string })?.message?.includes("Stepwise"),
    `bad output ${JSON.stringify(run.output)}`,
  );
  console.log("hello-world ok", run.output);

  // ── needs-approval ──────────────────────────────────────────────
  const trig2 = await client.trigger("needs-approval", {
    payload: { item: "deploy-prod" },
  });
  const runId2 = trig2.run.id;
  console.log("triggered needs-approval", runId2);

  // Wait until waiting
  let token: string | null = null;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    const d = await client.getRun(runId2);
    if (d.run.status === "waiting") {
      const waitStep = d.run.steps.find((s) => s.stepId === "approval");
      const out = waitStep?.output as { token?: string } | null;
      token = out?.token ?? null;
      break;
    }
    if (d.run.status === "failed") {
      throw new Error(`approval run failed early: ${JSON.stringify(d.run.error)}`);
    }
  }
  assert(token, "expected wait token on approval step");
  console.log("got token", token.slice(0, 12) + "…");

  await client.completeWaitToken(token, {
    output: { approved: true, note: "lgtm" },
  });

  let run2 = (await client.getRun(runId2)).run;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    run2 = (await client.getRun(runId2)).run;
    if (run2.status === "completed" || run2.status === "failed") break;
  }
  assert(run2.status === "completed", `approval status ${run2.status}`);
  const out2 = run2.output as {
    approved?: boolean;
    item?: string;
    note?: string;
  };
  assert(out2.approved === true && out2.item === "deploy-prod", JSON.stringify(out2));
  console.log("needs-approval ok", out2);

  console.log("\nPhase 4 e2e passed.");
} finally {
  worker.stop();
}
