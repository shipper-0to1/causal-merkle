/**
 * Compact inclusion / causal-knowledge proofs.
 *
 * A causal proof for event E is the set of all ancestors of E (the causal
 * closure). Anyone can re-hash and verify that E's material matches and that
 * the parent links close under the provided set.
 */

import type { CausalEvent } from "./event.js";
import { verifyEvent } from "./event.js";
import type { Hash } from "./hash.js";
import { isValidHash } from "./hash.js";

export interface CausalProof {
  /** Target event id being proven */
  target: Hash;
  /** Closed set of events: target + all its ancestors inside the original DAG */
  events: CausalEvent[];
}

export function buildProof(events: CausalEvent[], target: Hash): CausalProof {
  const byId = new Map(events.map((e) => [e.id, e]));
  if (!byId.has(target)) throw new Error(`Target not in event set: ${target}`);

  const needed = new Set<Hash>();
  const stack = [target];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (needed.has(id)) continue;
    needed.add(id);
    const node = byId.get(id);
    if (!node) continue;
    for (const p of node.parents) {
      if (byId.has(p) && !needed.has(p)) stack.push(p);
    }
  }

  const subset = events.filter((e) => needed.has(e.id));
  return { target, events: subset };
}

export interface ProofVerifyResult {
  ok: boolean;
  errors: string[];
}

export function verifyProof(proof: CausalProof): ProofVerifyResult {
  const errors: string[] = [];
  const byId = new Map<Hash, CausalEvent>();

  if (!isValidHash(proof.target)) {
    errors.push(`Invalid target hash: ${proof.target}`);
  }

  for (const e of proof.events) {
    if (!verifyEvent(e)) {
      errors.push(`Event content-hash mismatch: ${e.id}`);
    }
    byId.set(e.id, e);
  }

  if (!byId.has(proof.target)) {
    errors.push(`Target ${proof.target} not present in proof events`);
  }

  // Reconstruct ancestor set from target and ensure it equals the provided set
  if (byId.has(proof.target)) {
    const reachable = new Set<Hash>();
    const stack = [proof.target];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (reachable.has(id)) continue;
      reachable.add(id);
      const node = byId.get(id);
      if (!node) continue;
      for (const p of node.parents) {
        if (byId.has(p) && !reachable.has(p)) stack.push(p);
      }
    }
    for (const e of proof.events) {
      if (!reachable.has(e.id)) {
        errors.push(`Extraneous event in proof (not an ancestor of target): ${e.id}`);
      }
    }
    for (const id of reachable) {
      if (!byId.has(id)) {
        errors.push(`Missing ancestor in proof: ${id}`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
