import { defineConfig } from "vitest/config";

// Several tests start Chromium and a local server (fake live runs); under a loaded full run the 5 s default is too short.
export default defineConfig({ test: { testTimeout: 120_000, hookTimeout: 120_000 } });
