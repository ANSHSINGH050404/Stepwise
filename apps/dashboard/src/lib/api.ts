const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "http://localhost:4100";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as T & {
    error?: { code?: string; message?: string };
  };
  if (!res.ok) {
    throw new ApiError(
      res.status,
      json?.error?.code ?? "error",
      json?.error?.message ?? `Request failed (${res.status})`,
    );
  }
  return json as T;
}

export interface PublicUser {
  id: string;
  email: string | null;
  name: string | null;
  githubId: string | null;
  createdAt: string;
}

export interface EnvironmentSummary {
  id: string;
  name: "dev" | "prod";
  secretKeyPrefix: string;
  secretKeyLast4: string;
  workerTokenPrefix: string;
  workerTokenLast4: string;
  maxConcurrency: number;
  createdAt: string;
  updatedAt: string;
  keys?: { secretKey: string; workerToken: string };
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
  environments?: EnvironmentSummary[];
}

export interface RunSummary {
  id: string;
  environmentId: string;
  taskId: string;
  status: string;
  attempt: number;
  payload: unknown;
  output: unknown | null;
  error: { message?: string } | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  wakeAt: string | null;
  nextRetryAt: string | null;
}

export interface StepSummary {
  id: string;
  stepId: string;
  status: string;
  attempt: number;
  output: unknown | null;
  error: unknown | null;
  createdAt: string;
  completedAt: string | null;
}

export interface RunDetail extends RunSummary {
  steps: StepSummary[];
}

export const api = {
  me: () =>
    request<{ user: PublicUser; githubOAuthEnabled: boolean }>("GET", "/auth/me"),
  devLogin: (body?: { email?: string; name?: string }) =>
    request<{ user: PublicUser }>("POST", "/auth/dev-login", body ?? {}),
  logout: () => request<{ ok: true }>("POST", "/auth/logout"),
  listProjects: () =>
    request<{ projects: ProjectSummary[] }>("GET", "/projects"),
  createProject: (name: string) =>
    request<{
      project: ProjectSummary;
      environments: EnvironmentSummary[];
    }>("POST", "/projects", { name }),
  getProject: (id: string) =>
    request<{ project: ProjectSummary & { environments: EnvironmentSummary[] } }>(
      "GET",
      `/projects/${id}`,
    ),
  rotateKeys: (projectId: string, environmentId: string) =>
    request<{
      environment: EnvironmentSummary;
      keys: { secretKey: string; workerToken: string };
    }>(
      "POST",
      `/projects/${projectId}/environments/${environmentId}/rotate-keys`,
    ),
  listRuns: (projectId: string, environmentId: string, limit = 50) =>
    request<{ runs: RunSummary[] }>(
      "GET",
      `/projects/${projectId}/environments/${environmentId}/runs?limit=${limit}`,
    ),
  getRun: (projectId: string, environmentId: string, runId: string) =>
    request<{ run: RunDetail }>(
      "GET",
      `/projects/${projectId}/environments/${environmentId}/runs/${runId}`,
    ),
  trigger: (
    projectId: string,
    environmentId: string,
    taskId: string,
    body?: { payload?: unknown; idempotencyKey?: string },
  ) =>
    request<{ run: RunSummary; idempotentReplay: boolean }>(
      "POST",
      `/projects/${projectId}/environments/${environmentId}/tasks/${encodeURIComponent(taskId)}/trigger`,
      body ?? {},
    ),
};

export { API_URL };
