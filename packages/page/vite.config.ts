import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, mergeConfig } from "vite";
import { noDescriptions } from "./src/no-descriptions.js";

// One classic script (global `surfaces`) and one stylesheet, for pages with no
// build step that load their scripts with <script src>. React is inside;
// ECharts is not: the page loads its own copy first (window.echarts), so a host
// that already ships ECharts does not carry a second one.
const echartsShim = path.resolve(import.meta.dirname, "src/echarts-global.ts");
// The editors are CodeMirror, about a third of the bundle, and formatting brings sql-formatter; pages get a plain
// text box instead, with the same exports.
const plainEditor = path.resolve(import.meta.dirname, "src/plain-editor.tsx");

// Components that read from a backend of their own (alerts, lineage read from a backend) are left out: a plain page
// has nowhere to read them from, and the script draws a notice in their place (LEFT_OUT in src/index.tsx).
const leftOut = path.resolve(import.meta.dirname, "src/left-out.tsx");
const LEFT_OUT = ["alert/Alerts.js", "lineage/ColumnLineageView.js"];
// Every zod schema carries the code that writes it as JSON Schema; a page never asks for it (src/no-json-schema.ts).
const noJsonSchema = path.resolve(import.meta.dirname, "src/no-json-schema.ts");

/**
 * What all three scripts share. The document script is built from this (vite.document.config.ts) with
 * `writesJsonSchema`: its chat's prompt reads each component's props as JSON Schema, so the stand-in would throw
 * the moment a host gave it a model (it did, inside Claude, and the page went blank).
 */
export const sharedConfig = ({ writesJsonSchema = false }: { writesJsonSchema?: boolean } = {}) => defineConfig({
  plugins: [
    react(),
    {
      name: "surfaces-stand-ins",
      enforce: "pre",
      resolveId(source, importer) {
        if (!writesJsonSchema && importer && /[\\/]zod[\\/]/.test(importer) && /\/(json-schema-processors|to-json-schema)\.js$/.test(source)) return noJsonSchema;
        if (!importer?.includes(`${path.sep}components${path.sep}`)) return null;
        if (/editor\/(SqlEditor|CodeEditor|format)\.js$/.test(source)) return plainEditor;
        if (LEFT_OUT.some((file) => source.endsWith(file))) return leftOut;
        return null;
      },
    },
  ],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  resolve: {
    alias: [{ find: /^echarts(\/.*)?$/, replacement: echartsShim }],
  },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 4000,
    lib: {
      entry: path.resolve(import.meta.dirname, "src/index.tsx"),
      name: "surfaces",
      formats: ["iife"],
      fileName: () => "surfaces-page.js",
      cssFileName: "surfaces-page",
    },
  },
});

export const shared = sharedConfig();

// The page script, and the connected one built over it, also leave out the catalog's descriptions (src/no-descriptions.ts).
export default mergeConfig(shared, defineConfig({ plugins: [noDescriptions()] }));
