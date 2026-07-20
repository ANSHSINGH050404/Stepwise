import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class HttpError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function jsonError(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  details?: unknown,
) {
  return c.json(
    {
      error: { code, message, ...(details !== undefined ? { details } : {}) },
    },
    status,
  );
}

export function handleError(c: Context, err: unknown) {
  if (err instanceof HttpError) {
    return jsonError(c, err.status, err.code, err.message, err.details);
  }
  console.error(err);
  return jsonError(c, 500, "internal_error", "Internal server error");
}
