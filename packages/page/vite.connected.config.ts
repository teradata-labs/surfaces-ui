import path from "node:path";
import { defineConfig, mergeConfig } from "vite";
import base from "./vite.config.js";

// The page script with a data source over the viewer's connectors inside:
// one classic script, `surfaces-connected.js`, loaded in place of
// surfaces-page.js. The SQL parser is left out (src/no-parser.ts): it is
// 28 MB of WebAssembly, and a page with no server cannot load it.
export default mergeConfig(
  base,
  defineConfig({
    resolve: { alias: [{ find: /^@polyglot-sql\/sdk$/, replacement: path.resolve(import.meta.dirname, "src/no-parser.ts") }] },
    build: {
      emptyOutDir: false,
      lib: {
        entry: path.resolve(import.meta.dirname, "src/connected.tsx"),
        name: "surfaces",
        formats: ["iife"],
        fileName: () => "surfaces-connected.js",
        cssFileName: "surfaces-connected",
      },
    },
  }),
);
