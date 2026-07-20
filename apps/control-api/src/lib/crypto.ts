import { createHash, randomBytes } from "node:crypto";

/** SHA-256 hex digest for session tokens and API keys at rest. */
export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** URL-safe random secret (no padding). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}
