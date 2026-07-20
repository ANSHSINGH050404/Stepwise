# Stepwise — build phases

Track what shipped in each phase. Gates pause for approval before the next phase starts.

| Gate | Phases | Status |
|------|--------|--------|
| A | 0 + 1 (skeleton, protocol, Prisma db) | **done** |
| B | 2 (auth, projects, keys) | **done** |
| C | 3 (durability engine) | **done** |
| D | 4 (SDK, worker, examples) | **done** |
| E | 5 (dashboard) | **done** |
| F | 6 (limits, smoke/e2e) | **done** |

---

## Phase 0 — Monorepo skeleton + docs

**Status:** shipped (Gate A)

- Bun workspaces root (`apps/*`, `packages/*`, `examples/*`)
- `tsconfig.base.json`, `.env.example`
- Package stubs: `sdk`, `worker`, `control-api`, `dashboard`, `examples/basic`
- `system.md`, this file
- Scripts: `db:up`, `db:generate`, `db:migrate`, `typecheck`

---

## Phase 1 — Protocol + DB

**Status:** shipped (Gate A)

- `@stepwise/protocol` — wire types + `BETA_LIMITS`
- `@stepwise/db` — Prisma schema for User, Session, Project, Environment, Task, Run, Step, WaitToken, WorkerSession
- Indexes for claim/wake/idempotency/steps; shared `PrismaClient` export
- Initial migration applied against local Postgres

---

## Phase 2 — Control API product shell

**Status:** shipped (Gate B)

- Hono on :4100 (`apps/control-api`)
- `POST /auth/dev-login`, `GET /auth/me`, `POST /auth/logout`
- Optional GitHub OAuth (`GET /auth/github` + callback) when env configured
- Session cookie `stepwise_session` (hashed token in DB)
- `GET/POST /projects`, project detail, list envs
- Create project → auto `dev` + `prod` envs; keys shown **once**
- `POST .../rotate-keys` → new plaintext once; hashes stored
- Beta max 3 projects/user; CORS for dashboard origin
- Smoke: `bun run scripts/phase2-smoke.ts`

---

## Phase 3 — Orchestration engine

**Status:** shipped (Gate C)

- Machine API (`sk_`): trigger, list/get runs, wait-token complete/fail
- Worker API (`wk_`): register, heartbeat, claim, step checkpoint/complete/sleep/wait-for-token, run complete
- Replay-from-top memoization; attempts (first / resume / failure retry)
- Sleep → waiting + scheduler wake; wait tokens; fail/retry with backoff; completed steps retained
- Leases, env concurrency, stale workers
- Smoke: `bun run scripts/phase3-engine-smoke.ts`

---

## Phase 4 — SDK + worker + examples

**Status:** shipped (Gate D)

- `@stepwise/sdk` — `task()`, `createStepTools` / `step.run|sleep|waitForToken`, `StepwiseClient`, `SuspendedError`, `NonRetryableError`
- `@stepwise/worker` — register, heartbeat, claim loop, execute with replay-from-top, suspend/complete/fail
- `examples/basic` — `hello-world`, `needs-approval` + worker entry
- E2E: `bun run scripts/phase4-e2e.ts`

---

## Phase 5 — Dashboard

**Status:** shipped (Gate E)

- Next.js App Router on :3200, dark control-plane UI
- Dev login (+ GitHub when API OAuth configured)
- Projects grid, create project, keys-once modal, rotate keys
- Env switcher (`dev` / `prod`), trigger form, runs table (auto-refresh)
- Run detail + step timeline (auto-refresh)
- Session routes on control-api for trigger/list/get runs (no sk_ in browser after reveal)
- Smoke: `bun run scripts/phase5-dashboard-api-smoke.ts`
- `bun run dev:dashboard`

---

## Phase 6 — Limits, smoke/e2e, README

**Status:** shipped (Gate F)

- Monthly run quota per env (`maxRunsPerMonthPerEnv`)
- Clamp task concurrency + wait-token TTL; env concurrency bounds
- Scheduler soft retention prune (completed/failed older than `runRetentionDays`)
- `GET /limits` public beta limits
- `scripts/smoke.ts` — API happy path + project limit + payload 413
- `scripts/e2e-hello.ts` — real worker hello-world
- Root scripts: `bun run smoke`, `bun run e2e:hello`
- README quick-start demo path
