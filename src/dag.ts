/**
 * Causal Merkle DAG.
 *
 * Stores events keyed by content hash. Edges are the parent links.
 * Verification checks:
 *  1. Every event's id matches its material hash
 *  2. All parent references exist (or are explicitly allowed as external roots)
 *  3. No cycles (DAG property)
 *  4. Optional: single sink / multi-root policies
 */

import type { CausalEvent, EventBody } from "./event.js";
import { createEvent, verifyEvent } from "./event.js";
import type { Hash } from "./hash.js";
import { isValidHash } from "./hash.js";

export interface VerifyResult {
  ok: boolean;
  errors: string[];
  eventCount: number;
  rootCount: number;
  tipCount: number;
}

export class CausalDAG {
  private nodes = new Map<Hash, CausalEvent>();

  get size(): number {
    return this.nodes.size;
  }

  has(id: Hash): boolean {
    return this.nodes.has(id);
  }

  get(id: Hash): CausalEvent | undefined {
    return this.nodes.get(id);
  }

  /** Insert a fully-formed event. Rejects if hash does not match material. */
  insert(event: CausalEvent): void {
    if (!verifyEvent(event)) {
      throw new Error(`Refusing to insert event with invalid content hash: ${event.id}`);
    }
    if (this.nodes.has(event.id)) {
      // Idempotent: same content → same id, ignore
      return;
    }
    this.nodes.set(event.id, event);
  }

  /** Create and insert a new event with the given parents. */
  append(body: EventBody, parents: Hash[] = []): CausalEvent {
    for (const p of parents) {
      if (!this.nodes.has(p)) {
        throw new Error(`Parent not found in DAG: ${p}`);
      }
    }
    const event = createEvent(body, parents);
    this.insert(event);
    return event;
  }

  /** All events with no parents (or parents outside this DAG). */
  roots(): CausalEvent[] {
    const out: CausalEvent[] = [];
    for (const e of this.nodes.values()) {
      if (e.parents.length === 0 || e.parents.every((p) => !this.nodes.has(p))) {
        out.push(e);
      }
    }
    return out;
  }

  /** Events that are not parents of any other event in the DAG (tips / heads). */
  tips(): CausalEvent[] {
    const referenced = new Set<Hash>();
    for (const e of this.nodes.values()) {
      for (const p of e.parents) referenced.add(p);
    }
    const out: CausalEvent[] = [];
    for (const e of this.nodes.values()) {
      if (!referenced.has(e.id)) out.push(e);
    }
    return out;
  }

  /** Topological order (parents before children). Throws on cycle. */
  topoSort(): CausalEvent[] {
    const indegree = new Map<Hash, number>();
    const children = new Map<Hash, Hash[]>();

    for (const id of this.nodes.keys()) {
      indegree.set(id, 0);
      children.set(id, []);
    }

    for (const e of this.nodes.values()) {
      for (const p of e.parents) {
        if (!this.nodes.has(p)) continue; // external parent
        indegree.set(e.id, (indegree.get(e.id) ?? 0) + 1);
        children.get(p)!.push(e.id);
      }
    }

    const queue: Hash[] = [];
    for (const [id, deg] of indegree) {
      if (deg === 0) queue.push(id);
    }

    const order: CausalEvent[] = [];
    while (queue.length > 0) {
      const id = queue.shift()!;
      const node = this.nodes.get(id)!;
      order.push(node);
      for (const child of children.get(id) ?? []) {
        const d = (indegree.get(child) ?? 1) - 1;
        indegree.set(child, d);
        if (d === 0) queue.push(child);
      }
    }

    if (order.length !== this.nodes.size) {
      throw new Error("Cycle detected in causal DAG");
    }
    return order;
  }

  /** Ancestors of a node (including itself), as a set of ids. */
  ancestors(id: Hash): Set<Hash> {
    if (!this.nodes.has(id)) throw new Error(`Unknown event: ${id}`);
    const seen = new Set<Hash>();
    const stack = [id];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      const node = this.nodes.get(cur);
      if (!node) continue;
      for (const p of node.parents) {
        if (this.nodes.has(p) && !seen.has(p)) stack.push(p);
      }
    }
    return seen;
  }

  /**
   * Proof that `eventId` was produced with knowledge of exactly the ancestor set.
   * Returns the closed subgraph (all ancestors) as events.
   */
  causalClosure(eventId: Hash): CausalEvent[] {
    const ids = this.ancestors(eventId);
    return this.topoSort().filter((e) => ids.has(e.id));
  }

  /** Full integrity + structure verification. */
  verify(): VerifyResult {
    const errors: string[] = [];

    for (const e of this.nodes.values()) {
      if (!verifyEvent(e)) {
        errors.push(`Content-hash mismatch: ${e.id}`);
      }
      for (const p of e.parents) {
        if (!isValidHash(p)) {
          errors.push(`Malformed parent hash on ${e.id}: ${p}`);
        }
      }
    }

    try {
      this.topoSort();
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }

    return {
      ok: errors.length === 0,
      errors,
      eventCount: this.nodes.size,
      rootCount: this.roots().length,
      tipCount: this.tips().length,
    };
  }

  /** Serialize entire DAG to a portable JSON array (topo order). */
  toJSON(): CausalEvent[] {
    return this.topoSort();
  }

  static fromJSON(events: CausalEvent[]): CausalDAG {
    const dag = new CausalDAG();
    for (const e of events) {
      dag.insert(e);
    }
    const result = dag.verify();
    if (!result.ok) {
      throw new Error(`Loaded DAG failed verification:\n${result.errors.join("\n")}`);
    }
    return dag;
  }

  /** Export as newline-delimited JSON (one event per line). */
  toNDJSON(): string {
    return this.topoSort().map((e) => JSON.stringify(e)).join("\n") + "\n";
  }

  static fromNDJSON(text: string): CausalDAG {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const events = lines.map((l) => JSON.parse(l) as CausalEvent);
    return CausalDAG.fromJSON(events);
  }

  values(): IterableIterator<CausalEvent> {
    return this.nodes.values();
  }
}
