import type {
  RunDetail,
  RunSummary,
  TriggerRunResponse,
  WaitTokenMutationResponse,
} from "@stepwise/protocol";

export interface StepwiseClientOptions {
  /** Control API base URL, e.g. http://localhost:4100 */
  baseUrl: string;
  /** Environment secret key sk_… */
  secretKey: string;
  fetch?: typeof fetch;
}

export class StepwiseClient {
  private readonly baseUrl: string;
  private readonly secretKey: string;
  private readonly fetchFn: typeof fetch;

  constructor(opts: StepwiseClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.secretKey = opts.secretKey;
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
        Authorization: `Bearer ${this.secretKey}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json().catch(() => null)) as T & {
      error?: { message?: string; code?: string };
    };
    if (!res.ok) {
      const msg =
        json && typeof json === "object" && "error" in json
          ? (json as { error?: { message?: string } }).error?.message
          : undefined;
      throw new Error(
        msg ?? `StepwiseClient ${method} ${path} failed (${res.status})`,
      );
    }
    return json as T;
  }

  trigger(
    taskId: string,
    opts?: { payload?: unknown; idempotencyKey?: string },
  ): Promise<TriggerRunResponse> {
    return this.request("POST", `/v1/tasks/${encodeURIComponent(taskId)}/trigger`, {
      payload: opts?.payload ?? {},
      idempotencyKey: opts?.idempotencyKey,
    });
  }

  getRun(runId: string): Promise<{ run: RunDetail }> {
    return this.request("GET", `/v1/runs/${encodeURIComponent(runId)}`);
  }

  listRuns(opts?: {
    limit?: number;
    status?: string;
  }): Promise<{ runs: RunSummary[] }> {
    const q = new URLSearchParams();
    if (opts?.limit) q.set("limit", String(opts.limit));
    if (opts?.status) q.set("status", opts.status);
    const qs = q.toString();
    return this.request("GET", `/v1/runs${qs ? `?${qs}` : ""}`);
  }

  completeWaitToken(
    token: string,
    opts?: { output?: unknown },
  ): Promise<WaitTokenMutationResponse> {
    return this.request(
      "POST",
      `/v1/wait-tokens/${encodeURIComponent(token)}/complete`,
      { output: opts?.output },
    );
  }

  failWaitToken(
    token: string,
    opts?: { error?: { message: string; nonRetryable?: boolean } },
  ): Promise<WaitTokenMutationResponse> {
    return this.request(
      "POST",
      `/v1/wait-tokens/${encodeURIComponent(token)}/fail`,
      { error: opts?.error },
    );
  }
}
