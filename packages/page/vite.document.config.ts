import path from "node:path";
import { defineConfig, mergeConfig } from "vite";
import { sharedConfig } from "./vite.config.js";

// The page script with the deck and report editors and their files inside: one classic script,
// `surfaces-document.js`, loaded in place of surfaces-page.js (`surfaces.mountDocument`). The SQL parser is left
// out as in the connected script: a document's own rows are read as written.
// It keeps zod's JSON Schema writers, which the other two leave out: the deck editor's chat writes its prompt with them.
export default mergeConfig(
  sharedConfig({ writesJsonSchema: true }),
  defineConfig({
    resolve: { alias: [{ find: /^@polyglot-sql\/sdk$/, replacement: path.resolve(import.meta.dirname, "src/no-parser.ts") }] },
    build: {
      emptyOutDir: false,
      lib: {
        entry: path.resolve(import.meta.dirname, "src/document.tsx"),
        name: "surfaces",
        formats: ["iife"],
        fileName: () => "surfaces-document.js",
        cssFileName: "surfaces-document",
      },
    },
  }),
);
