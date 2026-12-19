// Bundles the component side of the table benchmark. Run after `pnpm build` at the repository's root.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({
  entryPoints: [here("./grid-entry.tsx")], bundle: true, minify: true, format: "esm", jsx: "automatic",
  outfile: here("./out/grid.js"), nodePaths: [here("../../../../packages/page/node_modules")],
  define: { "process.env.NODE_ENV": '"production"' }, loader: { ".css": "empty" }, logLevel: "warning",
});
await build({
  entryPoints: [here("./pages-entry.tsx")], bundle: true, minify: true, format: "esm", jsx: "automatic",
  outfile: here("./out/pages.js"), nodePaths: [here("../../../../packages/page/node_modules")],
  define: { "process.env.NODE_ENV": '"production"' }, loader: { ".css": "empty" }, logLevel: "warning",
});
