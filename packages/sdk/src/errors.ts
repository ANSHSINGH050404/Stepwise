/** Thrown when step.sleep / waitForToken suspends the attempt. */
export class SuspendedError extends Error {
  readonly suspended = true as const;

  constructor(
    message: string,
    public readonly kind: "sleep" | "waitForToken",
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "SuspendedError";
  }
}

export function isSuspendedError(err: unknown): err is SuspendedError {
  return (
    err instanceof SuspendedError ||
    (typeof err === "object" &&
      err !== null &&
      (err as { name?: string }).name === "SuspendedError" &&
      (err as { suspended?: boolean }).suspended === true)
  );
}

/** Fail the run immediately without retry. */
export class NonRetryableError extends Error {
  readonly nonRetryable = true as const;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "NonRetryableError";
  }
}

export function isNonRetryableError(err: unknown): err is NonRetryableError {
  return (
    err instanceof NonRetryableError ||
    (typeof err === "object" &&
      err !== null &&
      ((err as { nonRetryable?: boolean }).nonRetryable === true ||
        (err as { name?: string }).name === "NonRetryableError"))
  );
}
