# syntax=docker/dockerfile:1
#
# Stepwise dashboard (Next.js)
#
# Build from monorepo root:
#   docker build -f apps/dashboard/Dockerfile -t stepwise-dashboard .
#
#   docker run --rm -p 3200:3200 \
#     -e NEXT_PUBLIC_API_URL=http://localhost:4100 \
#     stepwise-dashboard

FROM oven/bun:1.3-debian AS base
WORKDIR /app

FROM base AS deps
COPY package.json bun.lock ./
COPY tsconfig.base.json ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/db/package.json packages/db/
COPY packages/sdk/package.json packages/sdk/
COPY packages/worker/package.json packages/worker/
COPY apps/control-api/package.json apps/control-api/
COPY apps/dashboard/package.json apps/dashboard/
COPY examples/basic/package.json examples/basic/
RUN bun install --frozen-lockfile

FROM deps AS build
COPY apps/dashboard apps/dashboard
# Next needs a public API URL at build time for NEXT_PUBLIC_*
ARG NEXT_PUBLIC_API_URL=http://localhost:4100
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app/apps/dashboard
RUN bun run build

# Production image — Node is more reliable for `next start`
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3200
ENV HOSTNAME=0.0.0.0

# Standalone output traces monorepo deps when outputFileTracingRoot is set
COPY --from=build /app/apps/dashboard/.next/standalone ./
COPY --from=build /app/apps/dashboard/.next/static ./apps/dashboard/.next/static
COPY --from=build /app/apps/dashboard/public ./apps/dashboard/public

EXPOSE 3200
CMD ["node", "apps/dashboard/server.js"]
