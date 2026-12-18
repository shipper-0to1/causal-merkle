/**
 * Content-addressing primitives.
 * Hash function is SHA-256; identifiers are hex-encoded (64 chars).
 */

import { createHash } from "node:crypto";
import { canonicalBytes } from "./canonical.js";

export type Hash = string; // lowercase hex SHA-256

export function sha256(data: Uint8Array | string): Hash {
  const h = createHash("sha256");
  h.update(typeof data === "string" ? data : Buffer.from(data));
  return h.digest("hex");
}

export function contentHash(value: unknown): Hash {
  return sha256(canonicalBytes(value));
}

/** Combine multiple hashes into one (order-sensitive). */
export function hashCombine(hashes: Hash[]): Hash {
  if (hashes.length === 0) return sha256(new Uint8Array(0));
  const joined = hashes.join("");
  return sha256(joined);
}

/** Merkle parent: H(left || right) with ordered concatenation. */
export function merkleParent(left: Hash, right: Hash): Hash {
  return sha256(left + right);
}

export function isValidHash(h: string): boolean {
  return /^[0-9a-f]{64}$/.test(h);
}
