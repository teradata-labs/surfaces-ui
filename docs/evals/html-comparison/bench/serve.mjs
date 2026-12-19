// A static file server for the benchmark pages. Maps a few paths to the built packages.
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL(".", import.meta.url));
const repo = join(here, "../../../..");
const MOUNTS = {
  "/pkg/page/": join(repo, "packages/page/dist/"),
  "/pkg/components/": join(repo, "packages/components/dist/"),
  "/pkg/echarts/": join(repo, "packages/components/node_modules/echarts/dist/"),
};
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
export function serve(port = 5299) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const mount = Object.keys(MOUNTS).find((m) => path.startsWith(m));
      const file = mount ? join(MOUNTS[mount], path.slice(mount.length)) : join(here, path);
      if (!existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      createReadStream(file).pipe(res);
    }).listen(port, "127.0.0.1", () => resolve(server));
  });
}
