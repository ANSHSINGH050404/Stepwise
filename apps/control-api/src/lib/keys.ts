import { BETA_LIMITS } from "@stepwise/protocol";
import { randomToken, sha256 } from "./crypto";

export type EnvName = "dev" | "prod";

export interface GeneratedCredential {
  /** Full secret shown once to the user. */
  plaintext: string;
  hash: string;
  prefix: string;
  last4: string;
}

/**
 * Generate sk_dev_… / sk_prod_… or wk_dev_… / wk_prod_…
 * Format: {kind}_{env}_{random}
 */
export function generateCredential(
  kind: "sk" | "wk",
  env: EnvName,
): GeneratedCredential {
  const plaintext = `${kind}_${env}_${randomToken(24)}`;
  const prefix =
    kind === "sk"
      ? plaintext.slice(0, `sk_${env}_`.length + 4)
      : plaintext.slice(0, `wk_${env}_`.length + 4);
  return {
    plaintext,
    hash: sha256(plaintext),
    prefix,
    last4: plaintext.slice(-4),
  };
}

export function defaultMaxConcurrency(): number {
  return BETA_LIMITS.defaultEnvConcurrency;
}

export function pairForEnvironment(env: EnvName) {
  return {
    secret: generateCredential("sk", env),
    worker: generateCredential("wk", env),
  };
}
