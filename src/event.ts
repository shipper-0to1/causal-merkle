/**
 * Causal event model.
 *
 * Every event is content-addressed: its id is the SHA-256 of its canonical body.
 * Parent links form a Merkle DAG that encodes causal dependency.
 */

import { contentHash, isValidHash, type Hash } from "./hash.js";
import { canonicalize } from "./canonical.js";

export type EventKind =
  | "observation"
  | "decision"
  | "action"
  | "tool_call"
  | "tool_result"
  | "state"
  | "branch"
  | "root"
  | "custom";

export interface EventBody {
  /** Event type / kind */
  kind: EventKind | string;
  /** Opaque payload (must be JSON-serializable) */
  payload: unknown;
  /** Optional human label */
  label?: string;
  /** Optional wall-clock timestamp (ISO 8601). Not part of causality. */
  ts?: string;
  /** Optional metadata (tags, agent id, etc.) */
  meta?: Record<string, unknown>;
}

export interface CausalEvent {
  /** Content-addressed id = H(canonical body + sorted parents) */
  id: Hash;
  /** Parent event ids this event causally depends on (sorted for determinism) */
  parents: Hash[];
  body: EventBody;
}

/** Material used to compute the event id (excludes the id itself). */
export interface EventMaterial {
  parents: Hash[];
  body: EventBody;
}

function normalizeParents(parents: Hash[]): Hash[] {
  const unique = [...new Set(parents)];
  for (const p of unique) {
    if (!isValidHash(p)) throw new Error(`Invalid parent hash: ${p}`);
  }
  return unique.sort();
}

export function materialHash(material: EventMaterial): Hash {
  const parents = normalizeParents(material.parents);
  // Canonical form: { parents, body } — body itself is canonicalized via contentHash path
  const envelope = {
    parents,
    body: material.body,
  };
  return contentHash(envelope);
}

export function createEvent(
  body: EventBody,
  parents: Hash[] = []
): CausalEvent {
  const normalized = normalizeParents(parents);
  const material: EventMaterial = { parents: normalized, body };
  const id = materialHash(material);
  return { id, parents: normalized, body };
}

export function verifyEvent(event: CausalEvent): boolean {
  if (!isValidHash(event.id)) return false;
  try {
    const expected = materialHash({ parents: event.parents, body: event.body });
    return expected === event.id;
  } catch {
    return false;
  }
}

export function eventToJSON(event: CausalEvent): string {
  return canonicalize(event);
}

export function eventFromJSON(json: string): CausalEvent {
  const parsed = JSON.parse(json) as CausalEvent;
  if (!verifyEvent(parsed)) {
    throw new Error(`Event failed content-address verification: ${parsed.id}`);
  }
  return parsed;
}
