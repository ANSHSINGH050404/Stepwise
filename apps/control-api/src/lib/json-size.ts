import { HttpError } from "./errors";

export function assertJsonSize(
  value: unknown,
  maxBytes: number,
  label: string,
): void {
  let size: number;
  try {
    size = Buffer.byteLength(JSON.stringify(value ?? null), "utf8");
  } catch {
    throw new HttpError(
      400,
      "not_json_serializable",
      `${label} must be JSON-serializable`,
    );
  }
  if (size > maxBytes) {
    throw new HttpError(
      413,
      "payload_too_large",
      `${label} is ${size} bytes (max ${maxBytes})`,
    );
  }
}
