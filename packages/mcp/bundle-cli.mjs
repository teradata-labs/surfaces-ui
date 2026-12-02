// Bundles the stdio server (src/cli.ts) into one file, dist/cli.js, so `npx @surfaces-ui/mcp` installs a handful of
// packages and not every Surfaces UI package the server is built from. Left out of the bundle, and so listed in
// this package's `dependencies`, are only the packages that find their own files at run time: DuckDB's native
// library and the ADBC driver manager, the SQL parser's WebAssembly, and Apache Arrow, whose classes must be the
// same ones a caller's code sees. The sample datasets' files are copied beside the bundle (dist/seeds-data),
// since their package would otherwise bring the UI packages with it.
import { rolldown } from "rolldown";
import { builtinModules, createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const { dependencies } = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"));
// Search by meaning is optional and installed by a person who wants it (`@surfaces-ui/embedder-local`, which brings
// an ONNX runtime of several hundred MB). The server imports it by a name held in a variable, which a bundler folds
// back into a plain import, so it is named here to keep it out.
const optional = ["@surfaces-ui/embedder-local"];
const external = new Set([...builtinModules, ...builtinModules.map((name) => `node:${name}`), ...Object.keys(dependencies), ...optional]);

const bundle = await rolldown({
  input: "src/cli.ts",
  platform: "node",
  external: (id) => external.has(id) || [...external].some((name) => id.startsWith(`${name}/`)),
  // A warning about an `eval` or a circular import in a dependency is not ours to fix; anything else is printed.
  onwarn(warning, warn) {
    if (warning.code === "EVAL" || warning.code === "CIRCULAR_DEPENDENCY") return;
    warn(warning);
  },
});
await bundle.write({ file: "dist/cli.js", format: "esm", codeSplitting: false, sourcemap: false });
await bundle.close();
// tsc wrote a map for the unbundled cli.js, which no longer matches.
fs.rmSync("dist/cli.js.map", { force: true });
const seeds = path.join(path.dirname(createRequire(import.meta.url).resolve("@surfaces-ui/seeds/package.json")), "data");
fs.rmSync("dist/seeds-data", { recursive: true, force: true });
fs.cpSync(seeds, "dist/seeds-data", { recursive: true });
console.log(`dist/cli.js: ${Math.round(fs.statSync("dist/cli.js").size / 1024)} kB`);
