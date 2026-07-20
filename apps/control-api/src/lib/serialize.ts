import type {
  Environment as DbEnvironment,
  Project as DbProject,
  User as DbUser,
} from "@stepwise/db";
import type {
  EnvironmentSummary,
  ProjectSummary,
  PublicUser,
} from "@stepwise/protocol";

export function toPublicUser(user: DbUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    githubId: user.githubId,
    createdAt: user.createdAt.toISOString(),
  };
}

export function toProjectSummary(project: DbProject): ProjectSummary {
  return {
    id: project.id,
    name: project.name,
    slug: project.slug,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export function toEnvironmentSummary(env: DbEnvironment): EnvironmentSummary {
  return {
    id: env.id,
    name: env.name as "dev" | "prod",
    secretKeyPrefix: env.secretKeyPrefix,
    secretKeyLast4: env.secretKeyLast4,
    workerTokenPrefix: env.workerTokenPrefix,
    workerTokenLast4: env.workerTokenLast4,
    maxConcurrency: env.maxConcurrency,
    createdAt: env.createdAt.toISOString(),
    updatedAt: env.updatedAt.toISOString(),
  };
}

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "project";
}
