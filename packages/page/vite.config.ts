import path from "node:path";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig, mergeConfig } from "vite";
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
// Every zod schema carries the code that writes it as JSON Schema; the page and connected scripts never ask for it
// (src/no-json-schema.ts). The document script does: its chat's prompt writes each component's props from it.
const noJsonSchema = path.resolve(import.meta.dirname, "src/no-json-schema.ts");
const noJsonSchemaWriters = (): Plugin => ({
  name: "surfaces-no-json-schema",
  enforce: "pre",
  resolveId(source, importer) {
    return importer && /[\\/]zod[\\/]/.test(importer) && /\/(json-schema-processors|to-json-schema)\.js$/.test(source) ? noJsonSchema : null;
  },
});

/** What all three scripts share. The document script is built from this (vite.document.config.ts). */
export const shared = defineConfig({
  plugins: [
    react(),
    {
      name: "surfaces-stand-ins",
      enforce: "pre",
      resolveId(source, importer) {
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

// The page script, and the connected one built over it, also leave out the catalog's descriptions (src/no-descriptions.ts)
// and zod's JSON Schema writers. Both are read by the document script, which is built from `shared` alone.
export default mergeConfig(shared, defineConfig({ plugins: [noDescriptions(), noJsonSchemaWriters()] }));
