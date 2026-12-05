import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type AppDocument, analyticsCatalog, isSlotPage, parseApp, validateApp } from "@surfaces-ui/spec";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "./cli.js";

const made: string[] = [];
function tempDir(name: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "create-surfaces-"));
  made.push(root);
  return path.join(root, name);
}
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("createApp", () => {
  it("writes a runnable app: template files, .gitignore, title, scripts and dependencies", () => {
    const dir = tempDir("My Sales_app");
    const pkg = createApp({ dir, log: () => {} });
    for (const file of [".gitignore", "index.html", "surfaces.config.ts", "vite.config.ts", "src/main.tsx", "src/app.json"]) {
      expect(fs.existsSync(path.join(dir, file)), file).toBe(true);
    }
    expect(fs.existsSync(path.join(dir, "_gitignore"))).toBe(false);
    expect(fs.readFileSync(path.join(dir, "index.html"), "utf8")).not.toContain("__TITLE__");
    expect(pkg).toMatchObject({ name: "my-sales_app", private: true, scripts: { dev: "vite", serve: "surfaces-dev" } });
    const deps = pkg.dependencies as Record<string, string>;
    expect(Object.keys(deps)).toEqual(expect.arrayContaining(["@surfaces-ui/chat", "@surfaces-ui/components", "@surfaces-ui/dev-server", "@surfaces-ui/agent-anthropic", "@anthropic-ai/sdk", "react"]));
    expect(pkg.overrides).toBeUndefined();
    expect(JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"))).toEqual(pkg);
  });

  it("refuses a folder that already has files in it", () => {
    const dir = tempDir("taken");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "keep.txt"), "mine");
    expect(() => createApp({ dir, log: () => {} })).toThrow(/not empty/);
    expect(fs.readdirSync(dir)).toEqual(["keep.txt"]);
  });

  it("starts with an app document the catalog accepts, and no screen written as code", () => {
    const dir = tempDir("whole-app");
    createApp({ dir, log: () => {} });
    const parsed = parseApp(JSON.parse(fs.readFileSync(path.join(dir, "src/app.json"), "utf8")));
    expect("app" in parsed).toBe(true);
    const app = (parsed as { app: AppDocument }).app;
    expect(validateApp(app, analyticsCatalog)).toEqual([]);
    expect(app.title).toBe("Whole app");
    expect(app.pages.map((p) => p.route)).toEqual(["/", "/orders", "/orders/[id]", "/chat"]);
    expect(app.pages.filter(isSlotPage).map((p) => p.slot)).toEqual(["chat"]);
    // The only TypeScript in src is the shell.
    expect(fs.readdirSync(path.join(dir, "src")).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts")).sort()).toEqual(["main.tsx", "vite-env.d.ts"]);
  });
});
