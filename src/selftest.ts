/**
 * Lightweight self-test runnable with: node dist/selftest.js
 * No external test runner required.
 */

import { canonicalize } from "./canonical.js";
import { contentHash, isValidHash } from "./hash.js";
import { createEvent, verifyEvent } from "./event.js";
import { CausalDAG } from "./dag.js";
import { buildProof, verifyProof } from "./proof.js";

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${msg}`);
  } else {
    failed++;
    console.error(`  ✗ ${msg}`);
  }
}

console.log("canonicalization");
{
  const a = canonicalize({ b: 1, a: 2 });
  const b = canonicalize({ a: 2, b: 1 });
  assert(a === b, "object key order is normalized");
  assert(canonicalize([3, 1, 2]) === "[3,1,2]", "arrays preserve order");
  assert(contentHash({ x: 1 }) === contentHash({ x: 1 }), "stable content hash");
  assert(contentHash({ x: 1 }) !== contentHash({ x: 2 }), "different content → different hash");
}

console.log("events");
{
  const e = createEvent({ kind: "root", payload: { n: 1 } });
  assert(isValidHash(e.id), "event id is valid hash");
  assert(verifyEvent(e), "fresh event verifies");
  const tampered = { ...e, body: { kind: "root", payload: { n: 2 } } };
  assert(!verifyEvent(tampered), "tampered event fails verification");
}

console.log("dag");
{
  const dag = new CausalDAG();
  const r = dag.append({ kind: "root", payload: {} });
  const a = dag.append({ kind: "observation", payload: { v: "a" } }, [r.id]);
  const b = dag.append({ kind: "observation", payload: { v: "b" } }, [r.id]);
  const c = dag.append({ kind: "decision", payload: { choice: "ab" } }, [a.id, b.id]);

  assert(dag.size === 4, "four events");
  assert(dag.tips().length === 1 && dag.tips()[0].id === c.id, "single tip is merge");
  assert(dag.roots().length === 1, "single root");

  const v = dag.verify();
  assert(v.ok, "dag verifies");

  const order = dag.topoSort();
  assert(order[0].id === r.id, "root first in topo");
  assert(order[order.length - 1].id === c.id, "merge last in topo");

  // Round-trip
  const nd = dag.toNDJSON();
  const dag2 = CausalDAG.fromNDJSON(nd);
  assert(dag2.size === dag.size, "ndjson round-trip preserves size");
  assert(dag2.verify().ok, "round-tripped dag verifies");
}

console.log("proofs");
{
  const dag = new CausalDAG();
  const r = dag.append({ kind: "root", payload: {} });
  const a = dag.append({ kind: "action", payload: { step: 1 } }, [r.id]);
  const b = dag.append({ kind: "action", payload: { step: 2 } }, [a.id]);

  const proof = buildProof(dag.toJSON(), b.id);
  const pv = verifyProof(proof);
  assert(pv.ok, "valid proof verifies");
  assert(proof.events.length === 3, "proof includes full chain");

  // Tamper proof
  const bad = {
    ...proof,
    events: proof.events.map((e, i) =>
      i === 1 ? { ...e, body: { kind: "action", payload: { step: 99 } } } : e
    ),
  };
  assert(!verifyProof(bad).ok, "tampered proof fails");
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
