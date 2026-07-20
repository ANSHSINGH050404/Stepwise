/**
 * Phase 5 API smoke: session-auth trigger + list/get runs (dashboard routes).
 * Requires control-api on :4100.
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

async function req(method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...jar.header() },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  jar.store(res);
  return { status: res.status, json: await res.json().catch(() => null) };
}

const login = await req("POST", "/auth/dev-login", {
  email: "phase5@test.local",
  name: "Phase5",
});
assert(login.status === 200, "login");

const project = await req("POST", "/projects", {
  name: `Dash Smoke ${Date.now()}`,
});
assert(project.status === 201, "project");
const projectId = project.json.project.id;
const env = project.json.environments.find((e: { name: string }) => e.name === "dev");
const envId = env.id;

const trig = await req(
  "POST",
  `/projects/${projectId}/environments/${envId}/tasks/hello-world/trigger`,
  { payload: { name: "ui" } },
);
assert(trig.status === 201, `trigger ${JSON.stringify(trig.json)}`);
const runId = trig.json.run.id;

const list = await req(
  "GET",
  `/projects/${projectId}/environments/${envId}/runs`,
);
assert(list.status === 200 && list.json.runs.some((r: { id: string }) => r.id === runId), "list");

const get = await req(
  "GET",
  `/projects/${projectId}/environments/${envId}/runs/${runId}`,
);
assert(get.status === 200 && get.json.run.id === runId, "get");

console.log("Phase 5 dashboard API smoke passed.");
