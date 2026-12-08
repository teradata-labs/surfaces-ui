import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Studio window. `pnpm --filter @surfaces-ui/studio dev` serves it alone, over the sample project.
export default defineConfig({ plugins: [react()], base: "./", build: { outDir: "dist", emptyOutDir: true } });
