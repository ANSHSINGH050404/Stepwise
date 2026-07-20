# Stepwise SDK — developer guide

> **You run the worker; we remember every step.**

Interactive version (styled): open the dashboard at **http://localhost:3200/docs**.

## Packages

| Package | Role |
|---------|------|
| `@stepwise/sdk` | `task()`, `step.*`, `StepwiseClient`, errors |
| `@stepwise/worker` | Register, claim, execute, report |

## Install (monorepo)

```ts
import { task, StepwiseClient, NonRetryableError } from "@stepwise/sdk";
import { startWorker } from "@stepwise/worker";
```

- Worker: `STEPWISE_WORKER_TOKEN=wk_…`
- App trigger: secret key `sk_…`

## task()

```ts
export const syncUser = task<{ userId: string }, { ok: boolean }>({
  id: "sync-user",
  retry: { maxAttempts: 3, minTimeoutMs: 1000, maxTimeoutMs: 60_000, factor: 2 },
  concurrencyLimit: 5,
  run: async (payload, { step, ctx }) => {
    // ctx: { runId, attempt, taskId }
    return { ok: true };
  },
});
```

## step.run / sleep / waitForToken

```ts
const user = await step.run("load", () => db.user(payload.userId));
await step.sleep("cooldown", "5s"); // 500ms | 1m | 2h | 1d
const decision = await step.waitForToken("approval", { timeoutMs: 86_400_000 });
```

## StepwiseClient (sk_)

```ts
const client = new StepwiseClient({
  baseUrl: "http://localhost:4100",
  secretKey: process.env.STEPWISE_SECRET_KEY!,
});

await client.trigger("hello-world", {
  payload: { name: "Ada" },
  idempotencyKey: "optional",
});
await client.getRun(runId);
await client.listRuns({ limit: 20 });
await client.completeWaitToken(token, { output: { approved: true } });
await client.failWaitToken(token, { error: { message: "no", nonRetryable: true } });
```

## Worker (wk_)

```ts
await startWorker({
  baseUrl: process.env.STEPWISE_API_URL!,
  workerToken: process.env.STEPWISE_WORKER_TOKEN!,
  tasks: [helloWorld],
  maxConcurrent: 2,
});
```

## Errors

- `NonRetryableError` — fail run immediately (no retry)
- `SuspendedError` — internal; worker ends attempt on sleep/wait

## Replay-from-top

1. Claim always re-enters `run()` from the start  
2. Completed steps return cached JSON  
3. Sleep/wait → `waiting`; process can exit  
4. Wake/token → re-queue → skip completed steps  

## Rules

1. **Stable step ids** for the same logical work  
2. **Side effects outside `step.run` may re-run** on resume  
3. **JSON-serializable** step outputs (size-capped)  

## Debug

1. Worker registered for that env?  
2. Run queued + concurrency allows claim?  
3. Step ids stable?  
4. Waiting without wake/token complete?  

See also: `system.md`, `examples/basic`, `GET /limits`.
