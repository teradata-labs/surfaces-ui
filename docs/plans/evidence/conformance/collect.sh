#!/bin/bash
# Runs every conformance test in the repository and writes results.json (totals per implementation) and
# reports.jsonl (every check of every report) beside this file. Run `pnpm build` first.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../../.." && pwd)"
out="$here/reports.jsonl"
rm -f "$out"
run() { (cd "$repo/$1" && SURFACES_CONFORMANCE_OUT="$out" pnpm exec vitest run "${@:2}" > /dev/null); }
run packages/data src/conformance/memory.test.ts
run packages/dev-server src/conformance.test.ts
run packages/datasource-duckdb-wasm src/conformance.test.ts
run apps/recipes src/own-datasource/conformance.test.ts src/own-operations/conformance.test.ts src/rest-datasource/conformance.test.ts
run packages/agent src/conformance.test.ts
run packages/agent-anthropic src/conformance.test.ts
run packages/agent-openai src/conformance.test.ts
run packages/agent-loom src/conformance.test.ts
node -e '
const fs = require("node:fs");
const reports = fs.readFileSync(process.argv[1], "utf8").trim().split("\n").map((line) => JSON.parse(line));
const rows = reports.map((r) => ({ interface: r.interface, subject: r.subject, passed: r.passed, failed: r.failed, skipped: r.skipped, skippedChecks: r.results.filter((c) => c.status === "skipped").map((c) => c.id) }));
fs.writeFileSync(process.argv[2], JSON.stringify(rows, null, 2) + "\n");
for (const r of rows) console.log(`${r.interface.padEnd(15)} ${r.subject.padEnd(50)} ${r.passed} passed, ${r.failed} failed, ${r.skipped} skipped`);
' "$out" "$here/results.json"
