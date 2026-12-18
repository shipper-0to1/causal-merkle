# causal-merkle

**Content-addressed Merkle DAG for tamper-evident causal execution traces.**

Hard-tech primitive for AI agent auditability, reproducible pipelines, and cryptographic provenance.

Every event is identified by the SHA-256 of its *canonical material* (body + sorted parent hashes). Parent links form a DAG that encodes **causal dependency**. Anyone holding a subset of events can verify integrity and reconstruct exactly what was known at any decision point — without trusting the storage layer.

```
                    ┌──────────┐
                    │   root   │
                    └────┬─────┘
                         │
              ┌──────────┼──────────┐
              ▼          ▼          │
         ┌────────┐ ┌────────┐     │
         │  obs₁  │ │  obs₂  │     │
         └────┬───┘ └───┬────┘     │
              │         │          │
              └────┬────┘          │
                   ▼               │
              ┌─────────┐          │
              │ decision│◄─────────┘  (multi-parent merge)
              └────┬────┘
                   ▼
              ┌─────────┐
              │  action │
              └─────────┘
```

## Why this exists

LLM agents make irreversible decisions (tool calls, spends, messages) based on a growing context. Today those traces are:

- Mutable log lines with no integrity
- Opaque blobs that can't prove "what the model knew"
- Impossible to branch or partially share without losing provenance

`causal-merkle` gives you:

| Property | Mechanism |
|---|---|
| **Tamper evidence** | Content-addressed events; any bit flip changes the id |
| **Causal knowledge proofs** | Closure over parent links = exact information set at decision time |
| **Reproducibility** | Same material → same hash; DAG is deterministic |
| **Branching** | Multiple tips / multi-parent merges for what-if trees |
| **Partial disclosure** | Ship only the causal closure of a tip; verifier needs nothing else |
| **Storage independence** | Verify offline from NDJSON; no trusted database |

## Install

```bash
npm install causal-merkle
# or clone and:
npm install && npm run build
```

## Library usage

```ts
import { CausalDAG, buildProof, verifyProof } from "causal-merkle";

const dag = new CausalDAG();

const root = dag.append({
  kind: "root",
  payload: { agent: "researcher", goal: "summarize paper" },
});

const obs = dag.append(
  { kind: "observation", payload: { doc: "arxiv:2401.00001", score: 0.94 } },
  [root.id]
);

const decision = dag.append(
  { kind: "decision", payload: { next: "extract_claims" } },
  [obs.id]
);

const action = dag.append(
  { kind: "action", payload: { tool: "extract", result: ["claim A", "claim B"] } },
  [decision.id, obs.id] // depends on both plan and source
);

// Integrity
console.log(dag.verify()); // { ok: true, eventCount: 4, ... }

// What did the agent know when it acted?
const proof = buildProof(dag.toJSON(), action.id);
console.log(verifyProof(proof)); // { ok: true, errors: [] }

// Portable trace
const ndjson = dag.toNDJSON();
```

## CLI

```bash
# Demo (prints a full agent-style trace)
npx causal-merkle demo

# Persistent trace file
npx causal-merkle init trace.ndjson
npx causal-merkle append trace.ndjson --kind root --payload '{"goal":"demo"}'
# → prints new event hash
npx causal-merkle append trace.ndjson --kind observation --payload '{"x":1}' \
  --parent <hash-from-above>
npx causal-merkle verify trace.ndjson
npx causal-merkle show trace.ndjson
npx causal-merkle tips trace.ndjson
npx causal-merkle proof trace.ndjson <event-id>
```

## Core model

### Event

```ts
interface CausalEvent {
  id: string;          // sha256(canonical({ parents, body }))
  parents: string[];   // sorted unique parent hashes
  body: {
    kind: string;      // observation | decision | action | tool_* | root | ...
    payload: unknown;  // JSON-serializable
    label?: string;
    ts?: string;       // wall clock (not causal)
    meta?: Record<string, unknown>;
  };
}
```

### Canonicalization

Objects are serialized with **sorted keys**, arrays preserve order, numbers are finite-only. This is a practical subset of ideas from RFC 8785 (JSON Canonicalization Scheme) so that semantically identical structures always hash identically.

### Verification

1. Recompute `id` from material for every event  
2. Topological sort (fails on cycles)  
3. Optional causal proof: closure around a target equals the provided event set  

### Proofs

A **causal proof** for event `E` is the set of all ancestors of `E` (including `E`). A verifier:

- Checks every event's content hash  
- Confirms the reachable set from `E` equals the provided set  
- Needs no external store  

This answers: *"Prove that when the agent emitted this action, it had observed documents X and Y and had already run tool Z."*

## Design notes (hard tech)

- **Hash function**: SHA-256. Ids are lowercase hex (64 chars). Easy to swap for BLAKE3 later.
- **No trusted timestamps for causality**: wall-clock `ts` is metadata only. Causal order is *only* the parent relation.
- **Multi-parent merges**: first-class. An action that depends on two independent observations links both.
- **External parents**: allowed. A DAG may reference hashes not present locally (e.g. shared global roots). Verification still checks internal integrity.
- **Idempotent insert**: same material → same id → insert is a no-op.
- **NDJSON transport**: one event per line, topo-sortable offline. Git-friendly.

## Non-goals

- Consensus / multi-writer CRDT (use a separate layer)
- Encryption or access control (compose with your own)
- Vector clocks or hybrid logical clocks (causal edges are explicit)

## Development

```bash
npm install
npm run build
node dist/selftest.js   # zero-dep self test
node dist/cli.js demo
```

## License

MIT
