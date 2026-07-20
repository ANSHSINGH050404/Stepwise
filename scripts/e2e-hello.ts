/**
 * End-to-end hello-world: real SDK worker + StepwiseClient.
 * Requires control-api on API_URL (default http://localhost:4100).
 */
import { StepwiseClient } from "../packages/sdk/src/index.ts";
import { StepwiseWorker } from "../packages/worker/src/index.ts";
import { helloWorld } from "../examples/basic/src/tasks.ts";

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

console.log("e2e-hello against", base);

await session("POST", "/auth/dev-login", {
  email: `e2e-hello-${Date.now()}@test.local`,
  name: "E2E Hello",
});
const created = await session("POST", "/projects", {
  name: `E2E Hello ${Date.now()}`,
});
assert(created.status === 201, `project ${JSON.stringify(created.json)}`);
const dev = created.json.environments.find(
  (e: { name: string }) => e.name === "dev",
);
const sk: string = dev.keys.secretKey;
const wk: string = dev.keys.workerToken;

const client = new StepwiseClient({ baseUrl: base, secretKey: sk });
const worker = new StepwiseWorker({
  baseUrl: base,
  workerToken: wk,
  tasks: [helloWorld],
  maxConcurrent: 1,
  pollIntervalMs: 400,
  heartbeatIntervalMs: 10_000,
  workerId: `e2e-hello-${Date.now()}`,
});
await worker.start();

try {
  const trig = await client.trigger("hello-world", {
    payload: { name: "E2E" },
  });
  const runId = trig.run.id;
  console.log("triggered", runId);

  let status = trig.run.status;
  let output: unknown = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const d = await client.getRun(runId);
    status = d.run.status;
    output = d.run.output;
    if (status === "completed" || status === "failed") break;
  }

  assert(status === "completed", `status=${status}`);
  const msg = (output as { message?: string })?.message ?? "";
  assert(msg.includes("E2E"), `output ${JSON.stringify(output)}`);
  console.log("output", output);
  console.log("e2e-hello passed.");
} finally {
  worker.stop();
}
