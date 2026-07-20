import type {
  ClaimedRun,
  TaskManifestEntry,
  WorkerClaimResponse,
  WorkerRegisterResponse,
} from "@stepwise/protocol";

export interface WorkerApiOptions {
  baseUrl: string;
  workerToken: string;
  fetch?: typeof fetch;
}

export class WorkerApi {
  private readonly baseUrl: string;
  private readonly workerToken: string;
  private readonly fetchFn: typeof fetch;

  constructor(opts: WorkerApiOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.workerToken = opts.workerToken;
    this.fetchFn = opts.fetch ?? fetch;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.workerToken}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json().catch(() => null)) as T & {
      error?: { message?: string };
    };
    if (!res.ok) {
      const msg =
        json && typeof json === "object" && "error" in json
          ? (json as { error?: { message?: string } }).error?.message
          : undefined;
      throw new Error(
        msg ?? `WorkerApi ${method} ${path} failed (${res.status})`,
      );
    }
    return json as T;
  }

  register(input: {
    workerId: string;
    version: string;
    tasks: TaskManifestEntry[];
  }): Promise<WorkerRegisterResponse> {
    return this.request("POST", "/v1/worker/register", input);
  }

  heartbeat(workerId: string): Promise<{ ok: true }> {
    return this.request("POST", "/v1/worker/heartbeat", { workerId });
  }

  claim(workerId: string, max?: number): Promise<WorkerClaimResponse> {
    return this.request("POST", "/v1/worker/claim", { workerId, max });
  }

  checkpoint(
    runId: string,
    workerId: string,
    stepId: string,
  ): Promise<{ status: "completed" | "pending" | "running"; output?: unknown }> {
    return this.request("POST", `/v1/runs/${runId}/steps/checkpoint`, {
      workerId,
      stepId,
    });
  }

  completeStep(
    runId: string,
    workerId: string,
    stepId: string,
    output: unknown,
  ): Promise<{ ok: true; stepId: string }> {
    return this.request("POST", `/v1/runs/${runId}/steps/complete`, {
      workerId,
      stepId,
      output,
    });
  }

  sleep(
    runId: string,
    workerId: string,
    stepId: string,
    opts: { duration?: string; wakeAt?: string },
  ): Promise<{ suspended: true; wakeAt: string }> {
    return this.request("POST", `/v1/runs/${runId}/steps/sleep`, {
      workerId,
      stepId,
      ...opts,
    });
  }

  waitForToken(
    runId: string,
    workerId: string,
    stepId: string,
    opts?: { timeoutMs?: number },
  ): Promise<
    | { suspended: true; token: string; expiresAt: string }
    | { suspended: false; alreadyCompleted: true; output?: unknown }
  > {
    return this.request("POST", `/v1/runs/${runId}/steps/wait-for-token`, {
      workerId,
      stepId,
      timeoutMs: opts?.timeoutMs,
    });
  }

  completeRun(
    runId: string,
    workerId: string,
    body: { output?: unknown; error?: unknown },
  ): Promise<{ ok: true; status: string; nextRetryAt?: string | null }> {
    return this.request("POST", `/v1/runs/${runId}/complete`, {
      workerId,
      ...body,
    });
  }
}

export type { ClaimedRun };
