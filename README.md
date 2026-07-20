# Stepwise

Code-first durable TypeScript workflows:

> **You run the worker; we remember every step.**

See [`system.md`](./system.md) for architecture and [`PHASES.md`](./PHASES.md) for build history.

## Stack

| Piece | Tech |
|-------|------|
| Monorepo | Bun workspaces |
| Control API | Hono on **:4100** |
| Dashboard | Next.js on **:3200** |
| Database | Postgres 16 + **Prisma** |
| Edge | `@stepwise/sdk` + `@stepwise/worker` |

## Docker

```bash
# Full stack: Postgres + control-api + dashboard
docker compose up --build

# API only image
docker build -t stepwise-api .
docker run --rm -p 4100:4100 \
  -e DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:5432/stepwise?schema=public \
  -e SESSION_SECRET=change-me \
  stepwise-api
```

| Service | Image / Dockerfile | Port |
|---------|-------------------|------|
| `control-api` | root `Dockerfile` | 4100 |
| `dashboard` | `apps/dashboard/Dockerfile` | 3200 |
| `postgres` | `postgres:16-alpine` | 5432 |

The API entrypoint runs `prisma migrate deploy` then starts Hono.

## Quick start (local demo)

```bash
# 1. Database
bun run db:up
bun install
# first time: create packages/db/.env with DATABASE_URL (see .env.example)
bun run db:migrate

# 2. Control plane
bun run dev:api

# 3. Dashboard (other terminal)
bun run dev:dashboard
# open http://localhost:3200 → Dev login → create project → copy keys once

# 4. Worker (other terminal) — paste wk_… from project create
set STEPWISE_API_URL=http://localhost:4100
set STEPWISE_WORKER_TOKEN=wk_dev_…
bun run examples/basic/src/worker.ts

# 5. Trigger from dashboard (task: hello-world) or:
# use sk_… with StepwiseClient / curl
```

| Service | Port |
|---------|------|
| Control API | 4100 |
| Dashboard | 3200 |
| Postgres | 5432 |

Copy root `.env.example` → `.env`. Keep `packages/db/.env` `DATABASE_URL` in sync with compose.

## Automated checks

API must be running (`bun run dev:api`).

```bash
bun run smoke          # API happy path + project limit + payload size
bun run e2e:hello      # real worker + hello-world (includes 2s sleep)
```

Optional phase scripts still available:

- `scripts/phase2-smoke.ts` … `phase5-dashboard-api-smoke.ts`
- `scripts/phase3-engine-smoke.ts` — sleep / wait-token / retry
- `scripts/phase4-e2e.ts` — hello-world + needs-approval

## SDK docs

- **In-app:** [http://localhost:3200/docs](http://localhost:3200/docs) (after `bun run dev:dashboard`)
- **Markdown:** [`docs/sdk.md`](./docs/sdk.md)

## Packages

| Package | Role |
|---------|------|
| `@stepwise/protocol` | Wire types + `BETA_LIMITS` |
| `@stepwise/db` | Prisma schema, migrations, client |
| `@stepwise/control-api` | Auth, projects, keys, durability engine, scheduler |
| `@stepwise/sdk` | `task()`, `step.*`, `StepwiseClient` |
| `@stepwise/worker` | Register / claim / execute |
| `@stepwise/dashboard` | Projects, trigger, run timeline |
| `examples/basic` | `hello-world`, `needs-approval` |

## Beta limits (`GET /limits`)

Enforced by the control plane (see `@stepwise/protocol` `BETA_LIMITS`):

| Limit | Default |
|-------|---------|
| Projects / user | 3 |
| Runs / env / month | 10_000 |
| Payload / step output | 256 KiB |
| Run output | 512 KiB |
| Env concurrency | default 10, max 50 |
| Active workers / env | 10 |
| Run retention | 30 days (completed/failed pruned by scheduler) |

## API map

### Auth / dashboard session
- `POST /auth/dev-login`, `GET /auth/me`, `POST /auth/logout`
- `GET/POST /projects`, rotate keys
- Session trigger/list runs under `/projects/:id/environments/:envId/…`

### Machine (`Authorization: Bearer sk_…`)
- `POST /v1/tasks/:taskId/trigger`
- `GET /v1/runs`, `GET /v1/runs/:runId`
- `POST /v1/wait-tokens/:token/complete` (+ fail)

### Worker (`Authorization: Bearer wk_…`)
- `POST /v1/worker/register` · `heartbeat` · `claim`
- Step: `checkpoint` · `complete` · `sleep` · `wait-for-token`
- `POST /v1/runs/:runId/complete`

## Debug order

1. Is the **worker registered** for that env token?
2. Is the run **queued** and is concurrency allowing claim?
3. Did **step ids** stay stable across replay?
4. Is the run **waiting** on sleep/token with no wake?

## Out of scope (v0)

Managed workers, cron product, child runs, orgs/SSO, CRiU freezes, full log search, self-host packaging.
