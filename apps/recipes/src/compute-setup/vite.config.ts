import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The recipe's page: `pnpm --filter @surfaces-ui/recipes exec vite src/compute-setup`.
export default defineConfig({ plugins: [react()] });
