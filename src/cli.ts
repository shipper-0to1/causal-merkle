#!/usr/bin/env node
/**
 * causal-merkle CLI
 *
 *   causal-merkle init                  Create an empty trace file
 *   causal-merkle append <file> --kind K --payload '{...}' [--parent HASH ...]
 *   causal-merkle verify <file>
 *   causal-merkle tips <file>
 *   causal-merkle roots <file>
 *   causal-merkle show <file> [id]
 *   causal-merkle proof <file> <id>
 *   causal-merkle demo                  Run an in-memory agent-trace demo
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { CausalDAG } from "./dag.js";
import { createEvent, type EventBody, type EventKind } from "./event.js";
import { buildProof, verifyProof } from "./proof.js";
import type { Hash } from "./hash.js";

function usage(): never {
  console.log(`causal-merkle — content-addressed causal execution traces

Usage:
  causal-merkle init <file>
  causal-merkle append <file> --kind <kind> --payload <json> [--parent <hash>]...
  causal-merkle verify <file>
  causal-merkle tips <file>
  causal-merkle roots <file>
  causal-merkle show <file> [event-id]
  causal-merkle proof <file> <event-id>
  causal-merkle demo

Kinds: observation | decision | action | tool_call | tool_result | state | branch | root | custom
`);
  process.exit(1);
}

function load(path: string): CausalDAG {
  if (!existsSync(path)) {
    console.error(`File not found: ${path}`);
    process.exit(1);
  }
  const text = readFileSync(path, "utf8");
  if (!text.trim()) return new CausalDAG();
  return CausalDAG.fromNDJSON(text);
}

function save(path: string, dag: CausalDAG): void {
  writeFileSync(path, dag.toNDJSON(), "utf8");
}

function parseArgs(argv: string[]) {
  const flags: Record<string, string[]> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      if (!flags[key]) flags[key] = [];
      flags[key].push(val);
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

function cmdInit(file: string) {
  if (existsSync(file)) {
    console.error(`Refusing to overwrite existing file: ${file}`);
    process.exit(1);
  }
  writeFileSync(file, "", "utf8");
  console.log(`Initialized empty trace: ${file}`);
}

function cmdAppend(file: string, flags: Record<string, string[]>) {
  const kind = (flags.kind?.[0] ?? "custom") as EventKind;
  const payloadRaw = flags.payload?.[0] ?? "{}";
  let payload: unknown;
  try {
    payload = JSON.parse(payloadRaw);
  } catch {
    console.error("Invalid --payload JSON");
    process.exit(1);
  }
  const parents = (flags.parent ?? []) as Hash[];
  const label = flags.label?.[0];
  const body: EventBody = { kind, payload };
  if (label) body.label = label;
  body.ts = new Date().toISOString();

  const dag = load(file);
  const event = dag.append(body, parents);
  save(file, dag);
  console.log(event.id);
}

function cmdVerify(file: string) {
  const dag = load(file);
  const result = dag.verify();
  if (result.ok) {
    console.log(`OK  events=${result.eventCount} roots=${result.rootCount} tips=${result.tipCount}`);
  } else {
    console.error("FAIL");
    for (const e of result.errors) console.error("  -", e);
    process.exit(1);
  }
}

function cmdTips(file: string) {
  const dag = load(file);
  for (const t of dag.tips()) {
    console.log(`${t.id}  ${t.body.kind}${t.body.label ? "  " + t.body.label : ""}`);
  }
}

function cmdRoots(file: string) {
  const dag = load(file);
  for (const r of dag.roots()) {
    console.log(`${r.id}  ${r.body.kind}${r.body.label ? "  " + r.body.label : ""}`);
  }
}

function cmdShow(file: string, id?: string) {
  const dag = load(file);
  if (id) {
    const e = dag.get(id);
    if (!e) {
      console.error("Event not found");
      process.exit(1);
    }
    console.log(JSON.stringify(e, null, 2));
  } else {
    for (const e of dag.topoSort()) {
      const parents = e.parents.length ? ` parents=${e.parents.map((p) => p.slice(0, 8)).join(",")}` : "";
      console.log(`${e.id.slice(0, 12)}…  ${e.body.kind.padEnd(12)} ${e.body.label ?? ""}${parents}`);
    }
  }
}

function cmdProof(file: string, id: string) {
  const dag = load(file);
  const events = dag.toJSON();
  const proof = buildProof(events, id);
  const v = verifyProof(proof);
  if (!v.ok) {
    console.error("Proof self-check failed:", v.errors);
    process.exit(1);
  }
  console.log(JSON.stringify(proof, null, 2));
  console.error(`# proof events: ${proof.events.length}  target: ${proof.target.slice(0, 12)}…`);
}

function cmdDemo() {
  console.log("=== causal-merkle agent trace demo ===\n");

  const dag = new CausalDAG();

  const root = dag.append({
    kind: "root",
    label: "session-start",
    payload: { agent: "research-bot", model: "demo-1", goal: "Summarize quantum error correction" },
    ts: new Date().toISOString(),
  });
  console.log("root     ", root.id.slice(0, 16) + "…");

  const obs1 = dag.append(
    {
      kind: "observation",
      label: "doc-retrieve",
      payload: { source: "arxiv:quant-ph/0403045", chars: 12040, relevance: 0.91 },
    },
    [root.id]
  );
  console.log("observe  ", obs1.id.slice(0, 16) + "…");

  const decision = dag.append(
    {
      kind: "decision",
      label: "plan",
      payload: { action: "extract_key_claims", reason: "high relevance paper" },
    },
    [obs1.id]
  );
  console.log("decide   ", decision.id.slice(0, 16) + "…");

  const toolCall = dag.append(
    {
      kind: "tool_call",
      label: "extract",
      payload: { tool: "claim_extractor", args: { max_claims: 5 } },
    },
    [decision.id]
  );
  const toolResult = dag.append(
    {
      kind: "tool_result",
      label: "extract",
      payload: {
        claims: [
          "Surface codes achieve threshold ~1%",
          "Logical error rate scales exponentially with distance",
        ],
      },
    },
    [toolCall.id]
  );
  console.log("tool     ", toolResult.id.slice(0, 16) + "…");

  const answer = dag.append(
    {
      kind: "action",
      label: "answer",
      payload: {
        text: "Quantum error correction via surface codes…",
        citations: [obs1.id.slice(0, 12)],
      },
    },
    [toolResult.id, obs1.id]
  );
  console.log("answer   ", answer.id.slice(0, 16) + "…");

  const v = dag.verify();
  console.log(`\nverify: ${v.ok ? "OK" : "FAIL"}  events=${v.eventCount} tips=${v.tipCount}`);

  const proof = buildProof(dag.toJSON(), answer.id);
  const pv = verifyProof(proof);
  console.log(`causal proof for answer: ${pv.ok ? "VALID" : "INVALID"}  (${proof.events.length} events in closure)`);

  console.log("\n--- NDJSON trace ---");
  console.log(dag.toNDJSON());
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) usage();

  const cmd = argv[0];
  const { flags, positional } = parseArgs(argv.slice(1));

  switch (cmd) {
    case "init":
      if (!positional[0]) usage();
      cmdInit(positional[0]);
      break;
    case "append":
      if (!positional[0]) usage();
      cmdAppend(positional[0], flags);
      break;
    case "verify":
      if (!positional[0]) usage();
      cmdVerify(positional[0]);
      break;
    case "tips":
      if (!positional[0]) usage();
      cmdTips(positional[0]);
      break;
    case "roots":
      if (!positional[0]) usage();
      cmdRoots(positional[0]);
      break;
    case "show":
      if (!positional[0]) usage();
      cmdShow(positional[0], positional[1]);
      break;
    case "proof":
      if (!positional[0] || !positional[1]) usage();
      cmdProof(positional[0], positional[1]);
      break;
    case "demo":
      cmdDemo();
      break;
    default:
      usage();
  }
}

main();
