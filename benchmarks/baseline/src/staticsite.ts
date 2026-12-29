import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { type Fixtures, toCsv } from "./fixtures.ts";
import { TABLES } from "./tables.ts";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".csv": "text/csv; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };

/** The page script and stylesheet of this checkout's build, beside the page as surfaces/: what an elements page loads. */
export const PAGE_SCRIPT_FILES = ["surfaces-page.js", "surfaces-page.css"];
export function writePageScripts(root: string, repo: string): void {
  const dir = path.join(root, "surfaces");
  mkdirSync(dir, { recursive: true });
  for (const name of PAGE_SCRIPT_FILES) copyFileSync(path.join(repo, "packages/page/dist", name), path.join(dir, name));
}

/**
 * What a static page has, and nothing more: its folder on a plain file server, with every table beside it as
 * data/<table>.json and data/<table>.csv. The same rows (and the same CSV bytes) the Surfaces side's DuckDB reads.
 */
export function writeDataFiles(root: string, fixtures: Fixtures): void {
  const dir = path.join(root, "data");
  mkdirSync(dir, { recursive: true });
  for (const spec of TABLES) {
    const fixture = fixtures[spec.name];
    if (!fixture) continue;
    writeFileSync(path.join(dir, `${spec.name}.json`), JSON.stringify(fixture.rows));
    writeFileSync(path.join(dir, `${spec.name}.csv`), toCsv(spec, fixture.rows));
  }
}

export interface StaticSite {
  url: string;
  close(): Promise<void>;
}

/** A plain file server over `root`: GET only, no listing, nothing outside the folder. */
export async function startStaticSite(root: string): Promise<StaticSite> {
  const base = path.resolve(root);
  const server = createServer((request, response) => {
    const name = decodeURIComponent((request.url ?? "/").split("?")[0] ?? "/");
    const file = path.resolve(base, `.${name}`);
    if (request.method !== "GET" || !file.startsWith(base + path.sep)) {
      response.statusCode = 404;
      return response.end();
    }
    try {
      const body = readFileSync(file);
      response.setHeader("content-type", TYPES[path.extname(file)] ?? "application/octet-stream");
      response.end(body);
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(() => resolve())) };
}
