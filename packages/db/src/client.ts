import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  __stepwisePrisma?: PrismaClient;
};

/**
 * Shared Prisma client. Reuses a singleton in dev to avoid connection storms
 * under hot reload.
 */
export function createPrismaClient(datasourceUrl?: string): PrismaClient {
  return new PrismaClient(
    datasourceUrl
      ? {
          datasources: {
            db: { url: datasourceUrl },
          },
        }
      : undefined,
  );
}

export const prisma: PrismaClient =
  globalForPrisma.__stepwisePrisma ?? createPrismaClient();

// Reuse across hot reloads in non-production (Bun / Node).
const nodeEnv =
  typeof globalThis !== "undefined" &&
  "process" in globalThis &&
  (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env
    ?.NODE_ENV;

if (nodeEnv !== "production") {
  globalForPrisma.__stepwisePrisma = prisma;
}
