"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Shell } from "@/components/Shell";
import { FadeItem, PageMotion, Stagger } from "@/components/motion";
import { api, type PublicUser } from "@/lib/api";

const sections = [
  { id: "overview", label: "Overview" },
  { id: "install", label: "Install" },
  { id: "concepts", label: "Core concepts" },
  { id: "task", label: "task()" },
  { id: "step-run", label: "step.run" },
  { id: "step-sleep", label: "step.sleep" },
  { id: "step-wait", label: "step.waitForToken" },
  { id: "errors", label: "Errors" },
  { id: "client", label: "StepwiseClient" },
  { id: "worker", label: "Worker" },
  { id: "replay", label: "Replay-from-top" },
  { id: "rules", label: "Rules" },
  { id: "example", label: "Full example" },
  { id: "debug", label: "Debug" },
];

function Code({ children }: { children: string }) {
  return (
    <pre className="docs-code">
      <code>{children.trim()}</code>
    </pre>
  );
}

function Inline({ children }: { children: React.ReactNode }) {
  return <code className="docs-inline">{children}</code>;
}

export default function DocsSdkPage() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [active, setActive] = useState("overview");

  useEffect(() => {
    api
      .me()
      .then((r) => setUser(r.user))
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    const els = sections
      .map((s) => document.getElementById(s.id))
      .filter(Boolean) as HTMLElement[];

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target?.id) setActive(visible.target.id);
      },
      { rootMargin: "-20% 0px -60% 0px", threshold: [0, 0.25, 0.5, 1] },
    );

    for (const el of els) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Shell user={user}>
      <PageMotion className="docs-layout">
        <aside className="docs-toc">
          <div className="docs-toc-title">SDK guide</div>
          <nav>
            {sections.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className={active === s.id ? "active" : ""}
                onClick={() => setActive(s.id)}
              >
                {s.label}
              </a>
            ))}
          </nav>
          <div className="docs-toc-foot">
            <Link href="/projects">← Back to app</Link>
          </div>
        </aside>

        <article className="docs-content">
          <Stagger>
            <FadeItem>
              <p className="docs-kicker">Developer docs · @stepwise/sdk</p>
              <h1 id="overview">Stepwise SDK</h1>
              <p className="docs-lead">
                Write background jobs as normal TypeScript functions. The control
                plane remembers every step so work survives crashes, deploys, and
                multi-day waits — without freezing your process.
              </p>
              <div className="docs-callout">
                <strong>One-liner:</strong> You run the worker; we remember every
                step.
              </div>
            </FadeItem>

            <FadeItem>
              <h2 id="install">Install</h2>
              <p>
                In this monorepo the packages are workspaces. From an app that
                already depends on them:
              </p>
              <Code>{`import { task, StepwiseClient, NonRetryableError } from "@stepwise/sdk";
import { startWorker } from "@stepwise/worker";`}</Code>
              <p>
                Worker process needs <Inline>STEPWISE_WORKER_TOKEN</Inline> (
                <Inline>wk_…</Inline>). Apps that trigger runs need{" "}
                <Inline>sk_…</Inline>.
              </p>
            </FadeItem>

            <FadeItem>
              <h2 id="concepts">Core concepts</h2>
              <div className="docs-grid">
                <div className="docs-card">
                  <h3>Task</h3>
                  <p>
                    Named workflow (<Inline>hello-world</Inline>). Registered
                    when a worker connects.
                  </p>
                </div>
                <div className="docs-card">
                  <h3>Run</h3>
                  <p>
                    One invocation: payload, status, attempt, output or error.
                  </p>
                </div>
                <div className="docs-card">
                  <h3>Step</h3>
                  <p>
                    Named durable unit. Memoized by stable{" "}
                    <Inline>stepId</Inline>.
                  </p>
                </div>
                <div className="docs-card">
                  <h3>Worker</h3>
                  <p>
                    Your process claims runs and re-executes{" "}
                    <Inline>run()</Inline> from the top.
                  </p>
                </div>
              </div>
            </FadeItem>

            <FadeItem>
              <h2 id="task">
                <Inline>task()</Inline>
              </h2>
              <p>Define a durable workflow.</p>
              <Code>{`import { task } from "@stepwise/sdk";

export const syncUser = task<{ userId: string }, { ok: boolean }>({
  id: "sync-user",                    // stable task name
  retry: {
    maxAttempts: 3,
    minTimeoutMs: 1000,
    maxTimeoutMs: 60_000,
    factor: 2,
  },
  concurrencyLimit: 5,                // optional per-task cap
  run: async (payload, { step, ctx }) => {
    // payload  — trigger body
    // step     — durable primitives
    // ctx      — { runId, attempt, taskId }
    return { ok: true };
  },
});`}</Code>
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Type</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <Inline>id</Inline>
                    </td>
                    <td>string</td>
                    <td>Required. Stable name used on trigger & register.</td>
                  </tr>
                  <tr>
                    <td>
                      <Inline>retry</Inline>
                    </td>
                    <td>
                      <Inline>RetryConfig</Inline>
                    </td>
                    <td>
                      Optional. <Inline>maxAttempts</Inline>, backoff fields.
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <Inline>concurrencyLimit</Inline>
                    </td>
                    <td>number?</td>
                    <td>Max concurrent running runs for this task.</td>
                  </tr>
                  <tr>
                    <td>
                      <Inline>run</Inline>
                    </td>
                    <td>
                      <Inline>(payload, tools) =&gt; Promise</Inline>
                    </td>
                    <td>Your workflow. Always starts from the top on resume.</td>
                  </tr>
                </tbody>
              </table>
            </FadeItem>

            <FadeItem>
              <h2 id="step-run">
                <Inline>step.run(id, fn)</Inline>
              </h2>
              <p>
                Durable unit of work. On first execution, runs{" "}
                <Inline>fn</Inline> and stores the JSON output. On replay, returns
                the cached value and <strong>does not</strong> call{" "}
                <Inline>fn</Inline> again.
              </p>
              <Code>{`const user = await step.run("load-user", async () => {
  return await db.users.find(payload.userId);
});

// later steps can use \`user\` — it is re-hydrated from the cache on resume`}</Code>
              <div className="docs-callout warn">
                Step outputs must be <strong>JSON-serializable</strong> and
                size-capped (default 256 KiB).
              </div>
            </FadeItem>

            <FadeItem>
              <h2 id="step-sleep">
                <Inline>step.sleep(id, duration)</Inline>
              </h2>
              <p>
                Suspends the run until the duration elapses. The worker process
                ends the attempt — no need to keep Node open for days.
              </p>
              <Code>{`await step.sleep("cooldown", "5s");   // also: 500ms, 1m, 2h, 1d`}</Code>
              <p>
                Control plane marks the run <Inline>waiting</Inline>, sets{" "}
                <Inline>wakeAt</Inline>, and the scheduler re-queues it later.
                On resume, the sleep step is skipped (already completed).
              </p>
            </FadeItem>

            <FadeItem>
              <h2 id="step-wait">
                <Inline>step.waitForToken(id, opts?)</Inline>
              </h2>
              <p>
                Human-in-the-loop / external resume. Suspends until something
                completes the wait token via the machine API or{" "}
                <Inline>StepwiseClient</Inline>.
              </p>
              <Code>{`const decision = await step.waitForToken("approval", {
  timeoutMs: 7 * 24 * 60 * 60 * 1000, // optional TTL
});
// decision === output from completeWaitToken(...)`}</Code>
              <Code>{`// App side (secret key sk_…)
const client = new StepwiseClient({
  baseUrl: "http://localhost:4100",
  secretKey: process.env.STEPWISE_SECRET_KEY!,
});

await client.completeWaitToken(token, {
  output: { approved: true, note: "lgtm" },
});`}</Code>
            </FadeItem>

            <FadeItem>
              <h2 id="errors">Errors</h2>
              <h3>
                <Inline>NonRetryableError</Inline>
              </h3>
              <p>
                Fail the run immediately — no backoff re-queue.
              </p>
              <Code>{`import { NonRetryableError } from "@stepwise/sdk";

if (!user) {
  throw new NonRetryableError("user not found");
}`}</Code>
              <h3>
                <Inline>SuspendedError</Inline>
              </h3>
              <p>
                Thrown internally by <Inline>sleep</Inline> /{" "}
                <Inline>waitForToken</Inline>. The worker catches it and ends the
                attempt cleanly — you normally do not catch this yourself.
              </p>
              <p>
                Helpers: <Inline>isSuspendedError(err)</Inline>,{" "}
                <Inline>isNonRetryableError(err)</Inline>.
              </p>
            </FadeItem>

            <FadeItem>
              <h2 id="client">
                <Inline>StepwiseClient</Inline>
              </h2>
              <p>
                App-side client using the environment <strong>secret key</strong>{" "}
                (<Inline>sk_dev_…</Inline> / <Inline>sk_prod_…</Inline>).
              </p>
              <Code>{`const client = new StepwiseClient({
  baseUrl: "http://localhost:4100",
  secretKey: process.env.STEPWISE_SECRET_KEY!,
});

// Trigger a run
const { run, idempotentReplay } = await client.trigger("hello-world", {
  payload: { name: "Ada" },
  idempotencyKey: "optional-stable-key",
});

// Inspect
const { run: detail } = await client.getRun(run.id);
const { runs } = await client.listRuns({ limit: 20, status: "queued" });

// Wait tokens
await client.completeWaitToken(token, { output: { approved: true } });
await client.failWaitToken(token, {
  error: { message: "rejected", nonRetryable: true },
});`}</Code>
            </FadeItem>

            <FadeItem>
              <h2 id="worker">
                Worker (<Inline>@stepwise/worker</Inline>)
              </h2>
              <p>
                Registers tasks, heartbeats, claims runs, invokes{" "}
                <Inline>run()</Inline> from the top, and maps success / suspend /
                failure to the control plane.
              </p>
              <Code>{`import { startWorker } from "@stepwise/worker";
import { helloWorld, needsApproval } from "./tasks";

const worker = await startWorker({
  baseUrl: process.env.STEPWISE_API_URL ?? "http://localhost:4100",
  workerToken: process.env.STEPWISE_WORKER_TOKEN!, // wk_…
  tasks: [helloWorld, needsApproval],
  maxConcurrent: 2,
  version: "0.0.1",
});

// worker.stop() on SIGINT`}</Code>
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>Option</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <Inline>baseUrl</Inline>
                    </td>
                    <td>Control API origin</td>
                  </tr>
                  <tr>
                    <td>
                      <Inline>workerToken</Inline>
                    </td>
                    <td>
                      <Inline>wk_…</Inline> only — never use secret key here
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <Inline>tasks</Inline>
                    </td>
                    <td>Array of <Inline>task()</Inline> definitions</td>
                  </tr>
                  <tr>
                    <td>
                      <Inline>maxConcurrent</Inline>
                    </td>
                    <td>How many runs this process pulls at once</td>
                  </tr>
                  <tr>
                    <td>
                      <Inline>workerId</Inline>
                    </td>
                    <td>Optional stable id (default random)</td>
                  </tr>
                </tbody>
              </table>
            </FadeItem>

            <FadeItem>
              <h2 id="replay">Replay-from-top</h2>
              <ol className="docs-ol">
                <li>
                  Worker claims a run and calls <Inline>run()</Inline> from the{" "}
                  <strong>beginning</strong>.
                </li>
                <li>
                  Each <Inline>step.run("id", fn)</Inline> hits the control plane:
                  if that step is already completed → return cached output;
                  otherwise execute <Inline>fn</Inline> and store output.
                </li>
                <li>
                  <Inline>sleep</Inline> / <Inline>waitForToken</Inline> → run
                  becomes <Inline>waiting</Inline>; worker ends the attempt.
                </li>
                <li>
                  Later, the plane re-queues the run; a worker claims again;
                  completed steps are skipped.
                </li>
              </ol>
              <p>
                That is why multi-day waits work without holding a Node process
                open.
              </p>
              <h3>Attempts</h3>
              <ul className="docs-ul">
                <li>
                  First claim → attempt <Inline>1</Inline>
                </li>
                <li>
                  Resume after sleep/wait → <strong>same</strong> attempt
                </li>
                <li>
                  Retry after failure → attempt increments (backoff)
                </li>
              </ul>
            </FadeItem>

            <FadeItem>
              <h2 id="rules">Rules you must learn</h2>
              <div className="docs-rules">
                <div className="docs-rule">
                  <span className="docs-rule-n">1</span>
                  <div>
                    <strong>Step ids must be stable</strong> for the same logical
                    work across replays. Prefer string literals, not{" "}
                    <Inline>{`step-\${Date.now()}`}</Inline>.
                  </div>
                </div>
                <div className="docs-rule">
                  <span className="docs-rule-n">2</span>
                  <div>
                    <strong>Side effects outside <Inline>step.run</Inline> may
                    re-run</strong> on retry/resume. Put DB writes, emails, and
                    API calls inside steps.
                  </div>
                </div>
                <div className="docs-rule">
                  <span className="docs-rule-n">3</span>
                  <div>
                    <strong>Outputs must be JSON-serializable</strong> (no
                    class instances, Maps, functions). Size is capped.
                  </div>
                </div>
              </div>
            </FadeItem>

            <FadeItem>
              <h2 id="example">Full example</h2>
              <Code>{`// tasks.ts
import { task } from "@stepwise/sdk";

export const helloWorld = task<{ name?: string }, { message: string }>({
  id: "hello-world",
  retry: { maxAttempts: 3, minTimeoutMs: 500 },
  run: async (payload, { step, ctx }) => {
    const name = await step.run("greet-name", async () => {
      return payload.name ?? "world";
    });

    await step.sleep("brief-pause", "2s");

    const message = await step.run("compose", async () => {
      return \`Hello, \${name}! (attempt \${ctx.attempt})\`;
    });

    return { message };
  },
});

// worker.ts
import { startWorker } from "@stepwise/worker";
import { helloWorld } from "./tasks";

await startWorker({
  baseUrl: process.env.STEPWISE_API_URL!,
  workerToken: process.env.STEPWISE_WORKER_TOKEN!,
  tasks: [helloWorld],
});

// app.ts — trigger
import { StepwiseClient } from "@stepwise/sdk";

const client = new StepwiseClient({
  baseUrl: process.env.STEPWISE_API_URL!,
  secretKey: process.env.STEPWISE_SECRET_KEY!,
});

await client.trigger("hello-world", { payload: { name: "Stepwise" } });`}</Code>
              <p>
                Local sample: <Inline>examples/basic</Inline> (
                <Inline>hello-world</Inline> +{" "}
                <Inline>needs-approval</Inline>).
              </p>
            </FadeItem>

            <FadeItem>
              <h2 id="debug">Debug order</h2>
              <ol className="docs-ol">
                <li>
                  Is the <strong>worker registered</strong> for that env token?
                </li>
                <li>
                  Is the run <strong>queued</strong> and is concurrency allowing
                  claim?
                </li>
                <li>
                  Did <strong>step ids</strong> stay stable across replay?
                </li>
                <li>
                  Is the run <strong>waiting</strong> on sleep/token with no
                  wake?
                </li>
              </ol>
              <p className="docs-foot">
                Also see <Link href="/">product overview</Link>,{" "}
                <Inline>system.md</Inline> in the repo, and{" "}
                <Inline>GET /limits</Inline> on the control API for beta caps.
              </p>
            </FadeItem>
          </Stagger>
        </article>
      </PageMotion>
    </Shell>
  );
}
