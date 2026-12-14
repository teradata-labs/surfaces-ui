#!/usr/bin/env node
// The three WebAssembly files the playground loads that are over Cloudflare Pages' 25 MiB limit per file: DuckDB
// (two builds) and the SQL parser. The Cloudflare build (SURFACES_WASM_CDN=1, see apps/playground/vite.config.ts)
// loads them from jsDelivr at the exact version installed, read from the packages' own package.json (never `latest`).
//
//   node scripts/wasm-cdn.mjs --check     download each file the build points at and compare its sha256 with the
//                                         installed package's file (the libraries fetch the wasm themselves, so
//                                         subresource integrity is not possible)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
/** Where each package is installed from: the workspace package that depends on it. */
const FILES = [
  { pkg: "@duckdb/duckdb-wasm", from: "apps/playground", file: "dist/duckdb-mvp.wasm", emitted: /^assets\/duckdb-mvp-[\w-]+\.wasm$/ },
  { pkg: "@duckdb/duckdb-wasm", from: "apps/playground", file: "dist/duckdb-eh.wasm", emitted: /^assets\/duckdb-eh-[\w-]+\.wasm$/ },
  { pkg: "@polyglot-sql/sdk", from: "packages/sql", file: "dist/polyglot_sql.wasm", emitted: /^assets\/polyglot_sql-[\w-]+\.wasm$/ },
];

/** The packages' folders, found by walking up from where each resolves (package.json is not always exported). */
function packageDir(pkg, from) {
  const require = createRequire(join(root, from, "package.json"));
  let dir = dirname(require.resolve(pkg));
  while (true) {
    try {
      if (JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).name === pkg) return dir;
    } catch {}
    const up = dirname(dir);
    if (up === dir) throw new Error(`${pkg} is not installed`);
    dir = up;
  }
}

/** Each file: the pattern of its name in the build, where it is installed, and its pinned jsDelivr address. */
export function wasmCdnFiles() {
  return FILES.map(({ pkg, from, file, emitted }) => {
    const dir = packageDir(pkg, from);
    const { version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    if (!/^\d+\.\d+\.\d+[\w.+-]*$/.test(version)) throw new Error(`${pkg} has no exact version: ${version}`);
    return { pkg, version, emitted, local: join(dir, file), url: `https://cdn.jsdelivr.net/npm/${pkg}@${version}/${file}` };
  });
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes("--check")) {
    for (const f of wasmCdnFiles()) console.log(f.url);
    process.exit(0);
  }
  let failed = false;
  for (const f of wasmCdnFiles()) {
    const expected = sha256(readFileSync(f.local));
    let got = "";
    try {
      const response = await fetch(f.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      got = sha256(new Uint8Array(await response.arrayBuffer()));
    } catch (error) {
      console.error(`::error::${f.url} could not be downloaded: ${error.message}`);
      failed = true;
      continue;
    }
    if (got === expected) console.log(`ok  ${got}  ${f.url}`);
    else {
      console.error(`::error::${f.url} is not the installed ${f.pkg}@${f.version} file (sha256 ${got}, expected ${expected})`);
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
}
