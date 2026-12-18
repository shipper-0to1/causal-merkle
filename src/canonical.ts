/**
 * Deterministic JSON canonicalization (RFC 8785-inspired, subset).
 * Ensures identical semantic objects always produce identical bytes → identical hashes.
 */

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
}

export function canonicalize(value: unknown): string {
  return serialize(value);
}

function serialize(value: unknown): string {
  if (value === null) return "null";
  if (value === true) return "true";
  if (value === false) return "false";

  const t = typeof value;
  if (t === "number") {
    if (!Number.isFinite(value as number)) {
      throw new Error(`Non-finite number cannot be canonicalized: ${value}`);
    }
    // Integer-looking numbers as integers, else shortest decimal
    if (Number.isInteger(value as number)) return String(value);
    // Avoid scientific notation surprises: use JSON which is stable for finite numbers
    return JSON.stringify(value);
  }
  if (t === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const parts = value.map((item) => serialize(item));
    return `[${parts.join(",")}]`;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    const parts = keys.map((k) => `${JSON.stringify(k)}:${serialize(value[k])}`);
    return `{${parts.join(",")}}`;
  }
  throw new Error(`Unsupported type for canonicalization: ${t}`);
}

/**
 * Stable byte representation used as hash input.
 */
export function canonicalBytes(value: unknown): Uint8Array {
  const s = canonicalize(value);
  return new TextEncoder().encode(s);
}
