import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The demo is built once and served by serve.mjs, which also answers the editors' chat.
export default defineConfig({
  plugins: [react()],
  build: { target: "es2022", outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 8000 },
});
