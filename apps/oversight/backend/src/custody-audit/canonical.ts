import crypto from "node:crypto";

export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }

  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalStringify(record[key])}`)
    .join(",")}}`;
}

export function sha256Canonical(payload: Record<string, unknown>): string {
  return crypto
    .createHash("sha256")
    .update(canonicalStringify(payload), "utf8")
    .digest("hex");
}
