/**
 * causal-merkle
 *
 * Content-addressed Merkle DAG for tamper-evident causal execution traces.
 *
 * Use cases:
 *  - AI agent audit logs (what the agent knew when it decided)
 *  - Reproducible scientific / data pipelines
 *  - Multi-agent coordination with cryptographic provenance
 *  - Branching "what-if" experiment trees
 */

export { canonicalize, canonicalBytes } from "./canonical.js";
export {
  sha256,
  contentHash,
  hashCombine,
  merkleParent,
  isValidHash,
  type Hash,
} from "./hash.js";
export {
  createEvent,
  verifyEvent,
  eventToJSON,
  eventFromJSON,
  materialHash,
  type EventKind,
  type EventBody,
  type CausalEvent,
  type EventMaterial,
} from "./event.js";
export { CausalDAG, type VerifyResult } from "./dag.js";
export {
  buildProof,
  verifyProof,
  type CausalProof,
  type ProofVerifyResult,
} from "./proof.js";
