#!/bin/sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL is required" >&2
  exit 1
fi

echo "[entrypoint] prisma migrate deploy…"
cd /app/packages/db
bunx prisma migrate deploy
cd /app

echo "[entrypoint] starting control-api on :${PORT:-4100}"
exec bun run apps/control-api/src/index.ts
