// Serves the built demo (dist, with local/ in front of it) on 127.0.0.1, and answers the editors' chat with the `claude` command on this computer
// (Claude Code, signed in as whoever runs this). No key is read or kept here. Run: node serve.mjs [port]
import { spawn } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const roots = [path.join(import.meta.dirname, "local"), path.join(import.meta.dirname, "dist")];
const port = Number(process.argv[2] ?? 5392);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml" };
const MODEL = process.env.DECK_MODEL ?? "sonnet";
const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);

/** One turn: the system prompt and the conversation in, the model's text out. The model is given no tools. */
function askClaude({ system, messages }) {
  const prompt = messages.length === 1 ? messages[0].content : messages.map((m) => `${m.role === "user" ? "Person" : "You answered"}:\n${m.content}`).join("\n\n---\n\n");
  return new Promise((resolve, reject) => {
    const child = spawn("claude", ["-p", "--model", MODEL, "--system-prompt", system, "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--output-format", "json"], { cwd: tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("error", (error) => reject(new Error(`Could not run claude: ${error.message}`)));
    child.on("close", (code) => {
      try {
        const read = JSON.parse(out);
        if (read.is_error || typeof read.result !== "string") {
          const why = String(read.result ?? "The model gave no answer.");
          return reject(new Error(/authenticate|log ?in|OAuth/i.test(why) ? `${why}. Sign in once by running "claude" in a terminal and typing /login, then ask again.` : why));
        }
        resolve(read.result);
      } catch {
        reject(new Error(err.trim() || out.trim().slice(0, 300) || `claude ended with code ${code}.`));
      }
    });
    const timer = setTimeout(() => child.kill(), 180_000);
    child.on("close", () => clearTimeout(timer));
    child.stdin.end(prompt);
  });
}

const json = (res, status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  // Only this page may ask: a request must name this server as its host and, when it has one, as its origin.
  if (!hosts.has(req.headers.host ?? "")) return json(res, 403, { error: "Not this server." });
  if (url.pathname === "/api/ask") {
    if (req.method === "GET") return json(res, 200, { available: true, model: MODEL });
    const origin = req.headers.origin;
    if (req.method !== "POST" || !req.headers["content-type"]?.startsWith("application/json") || (origin && !hosts.has(new URL(origin).host))) return json(res, 403, { error: "Not allowed." });
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2_000_000) return json(res, 413, { error: "Too large." });
    }
    try {
      const request = JSON.parse(body);
      if (typeof request.system !== "string" || !Array.isArray(request.messages) || request.messages.length === 0) return json(res, 400, { error: "Send { system, messages }." });
      return json(res, 200, { text: await askClaude(request) });
    } catch (error) {
      return json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
  }
  const asked = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = roots.map((root) => [root, path.join(root, asked, url.pathname.endsWith("/") ? "index.html" : "")]).find(([root, at]) => at.startsWith(root) && existsSync(at) && statSync(at).isFile())?.[1];
  if (!file) return res.writeHead(404).end("Not found");
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" });
  createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`Deck at http://localhost:${port}/  (chat answered by claude, model ${MODEL})`));
