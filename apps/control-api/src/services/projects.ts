import { prisma } from "@stepwise/db";
import { BETA_LIMITS } from "@stepwise/protocol";
import type { EnvironmentKeysOnce } from "@stepwise/protocol";
import { HttpError } from "../lib/errors";
import { defaultMaxConcurrency, pairForEnvironment } from "../lib/keys";
import { clampEnvConcurrency } from "../lib/limits";
import {
  slugify,
  toEnvironmentSummary,
  toProjectSummary,
} from "../lib/serialize";

export async function listProjectsForUser(userId: string) {
  const projects = await prisma.project.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { environments: { orderBy: { name: "asc" } } },
  });
  return projects.map((p) => ({
    ...toProjectSummary(p),
    environments: p.environments.map(toEnvironmentSummary),
  }));
}

export async function getProjectForUser(userId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
    include: { environments: { orderBy: { name: "asc" } } },
  });
  if (!project) {
    throw new HttpError(404, "project_not_found", "Project not found");
  }
  return {
    ...toProjectSummary(project),
    environments: project.environments.map(toEnvironmentSummary),
  };
}

export async function createProjectForUser(userId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80) {
    throw new HttpError(
      400,
      "invalid_name",
      "Project name must be 1–80 characters",
    );
  }

  const count = await prisma.project.count({ where: { userId } });
  if (count >= BETA_LIMITS.maxProjectsPerUser) {
    throw new HttpError(
      403,
      "project_limit",
      `Beta limit: max ${BETA_LIMITS.maxProjectsPerUser} projects per user`,
    );
  }

  let slug = slugify(trimmed);
  const existing = await prisma.project.findUnique({
    where: { userId_slug: { userId, slug } },
  });
  if (existing) {
    slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  }

  const devKeys = pairForEnvironment("dev");
  const prodKeys = pairForEnvironment("prod");
  const maxConcurrency = clampEnvConcurrency(defaultMaxConcurrency());

  const project = await prisma.project.create({
    data: {
      userId,
      name: trimmed,
      slug,
      environments: {
        create: [
          {
            name: "dev",
            secretKeyHash: devKeys.secret.hash,
            secretKeyPrefix: devKeys.secret.prefix,
            secretKeyLast4: devKeys.secret.last4,
            workerTokenHash: devKeys.worker.hash,
            workerTokenPrefix: devKeys.worker.prefix,
            workerTokenLast4: devKeys.worker.last4,
            maxConcurrency,
          },
          {
            name: "prod",
            secretKeyHash: prodKeys.secret.hash,
            secretKeyPrefix: prodKeys.secret.prefix,
            secretKeyLast4: prodKeys.secret.last4,
            workerTokenHash: prodKeys.worker.hash,
            workerTokenPrefix: prodKeys.worker.prefix,
            workerTokenLast4: prodKeys.worker.last4,
            maxConcurrency,
          },
        ],
      },
    },
    include: { environments: { orderBy: { name: "asc" } } },
  });

  const keysByName: Record<string, EnvironmentKeysOnce> = {
    dev: {
      secretKey: devKeys.secret.plaintext,
      workerToken: devKeys.worker.plaintext,
    },
    prod: {
      secretKey: prodKeys.secret.plaintext,
      workerToken: prodKeys.worker.plaintext,
    },
  };

  return {
    project: toProjectSummary(project),
    environments: project.environments.map((env) => ({
      ...toEnvironmentSummary(env),
      keys: keysByName[env.name]!,
    })),
  };
}

export async function rotateEnvironmentKeys(
  userId: string,
  projectId: string,
  environmentId: string,
) {
  const env = await prisma.environment.findFirst({
    where: {
      id: environmentId,
      projectId,
      project: { userId },
    },
  });
  if (!env) {
    throw new HttpError(404, "environment_not_found", "Environment not found");
  }
  if (env.name !== "dev" && env.name !== "prod") {
    throw new HttpError(400, "invalid_environment", "Invalid environment name");
  }

  const pair = pairForEnvironment(env.name);
  const updated = await prisma.environment.update({
    where: { id: env.id },
    data: {
      secretKeyHash: pair.secret.hash,
      secretKeyPrefix: pair.secret.prefix,
      secretKeyLast4: pair.secret.last4,
      workerTokenHash: pair.worker.hash,
      workerTokenPrefix: pair.worker.prefix,
      workerTokenLast4: pair.worker.last4,
    },
  });

  return {
    environment: toEnvironmentSummary(updated),
    keys: {
      secretKey: pair.secret.plaintext,
      workerToken: pair.worker.plaintext,
    } satisfies EnvironmentKeysOnce,
  };
}
