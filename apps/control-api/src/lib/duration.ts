/**
 * Parse duration strings like "5s", "1m", "2h", "1d" into milliseconds.
 */
export function parseDurationMs(input: string): number {
  const trimmed = input.trim();
  const m = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/i.exec(trimmed);
  if (!m) {
    throw new Error(
      `Invalid duration "${input}" (use e.g. 500ms, 5s, 1m, 2h, 1d)`,
    );
  }
  const n = Number(m[1]);
  const unit = m[2]!.toLowerCase();
  switch (unit) {
    case "ms":
      return n;
    case "s":
      return n * 1000;
    case "m":
      return n * 60_000;
    case "h":
      return n * 3_600_000;
    case "d":
      return n * 86_400_000;
    default:
      throw new Error(`Invalid duration unit in "${input}"`);
  }
}
