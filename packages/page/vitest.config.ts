import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests use the packages as they are; the ECharts stand-in is only for the bundle (vite.config.ts).
// The parser stand-in is here too, so the connector is tested as the connected bundle runs it.
export default defineConfig({
  resolve: { alias: [{ find: /^@polyglot-sql\/sdk$/, replacement: path.resolve(import.meta.dirname, "src/no-parser.ts") }] },
  test: { include: ["src/**/*.test.{ts,tsx}"], server: { deps: { inline: [/@surfaces-ui\//] } } },
});
