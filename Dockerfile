# syntax=docker/dockerfile:1
#
# Stepwise control-api (Bun + Prisma + Hono)
#
#   docker build -t stepwise-api .
#   docker run --rm -p 4100:4100 \
#     -e DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:5432/stepwise \
#     -e SESSION_SECRET=change-me \
#     stepwise-api
#
# Or: docker compose up --build

FROM oven/bun:1.3-debian AS base
WORKDIR /app

# OpenSSL for Prisma engines
RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# ── install workspace deps (layer-cached) ───────────────────────────
FROM base AS deps
COPY package.json bun.lock ./
COPY tsconfig.base.json ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/db/package.json packages/db/
COPY apps/control-api/package.json apps/control-api/
# Stubs so workspaces resolve without pulling everything
COPY packages/sdk/package.json packages/sdk/
COPY packages/worker/package.json packages/worker/
COPY apps/dashboard/package.json apps/dashboard/
COPY examples/basic/package.json examples/basic/
RUN bun install --frozen-lockfile

# ── app sources + prisma generate ───────────────────────────────────
FROM deps AS build
COPY packages/protocol packages/protocol
COPY packages/db packages/db
COPY apps/control-api apps/control-api
WORKDIR /app/packages/db
# DATABASE_URL only needed at runtime for migrate; generate needs a dummy
ENV DATABASE_URL="postgresql://postgres:postgres@localhost:5432/stepwise?schema=public"
RUN bunx prisma generate
WORKDIR /app

# ── runtime ─────────────────────────────────────────────────────────
FROM base AS runtime
ENV NODE_ENV=production
ENV PORT=4100
WORKDIR /app

COPY --from=build /app/package.json /app/bun.lock ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/control-api ./apps/control-api
COPY --from=build /app/tsconfig.base.json ./
COPY docker/control-api-entrypoint.sh /entrypoint.sh
# Normalize CRLF if the host is Windows
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh

EXPOSE 4100
ENTRYPOINT ["/entrypoint.sh"]
