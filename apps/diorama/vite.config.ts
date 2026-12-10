import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig } from "vite";

/**
 * Lets the page talk to Claude without a key in the browser, while developing: `/api/anthropic/*` is forwarded to
 * api.anthropic.com with `ANTHROPIC_API_KEY` from this server's environment added, and `/api/diorama/agents` says
 * whether there is one (by model name only), with the models a local Ollama has. With no key, only the scripted director
 * and local models are offered.
 * A production build has neither route: a team serving Diorama puts its own proxy in front of its own key.
 */
function claudeProxy(): Plugin {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-5-5";
  return {
    name: "diorama-claude-proxy",
    apply: "serve",
    config: () =>
      key
        ? {
            server: {
              proxy: {
                "/api/anthropic": {
                  target: "https://api.anthropic.com",
                  changeOrigin: true,
                  rewrite: (path) => path.replace(/^\/api\/anthropic/, ""),
                  configure: (proxy) => {
                    proxy.on("proxyReq", (req) => {
                      // Whatever the page sent, the key is this server's own.
                      req.removeHeader("authorization");
                      req.setHeader("x-api-key", key);
                      req.removeHeader("anthropic-dangerous-direct-browser-access");
                      req.removeHeader("origin");
                    });
                  },
                },
              },
            },
          }
        : {},
    configureServer(server) {
      server.middlewares.use("/api/diorama/agents", async (_req, res) => {
        let ollama: string[] = [];
        try {
          const r = await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(800) });
          if (r.ok) ollama = (((await r.json()) as { models?: { name: string }[] }).models ?? []).map((m) => m.name);
        } catch {
          // Ollama is not running on this machine.
        }
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ ...(key ? { claude: { model } } : {}), ollama }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), claudeProxy()],
  server: { port: 5230 },
  // Manifold ships its own wasm, loaded by address.
  optimizeDeps: { exclude: ["manifold-3d"] },
  test: { environment: "node" },
} as Parameters<typeof defineConfig>[0]);
