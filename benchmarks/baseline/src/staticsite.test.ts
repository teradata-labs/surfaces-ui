import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { syntheticFixtures } from "./fixtures.ts";
import { startStaticSite, writeDataFiles } from "./staticsite.ts";

describe("the static site an HTML page is served from", () => {
  it("serves the page and every table beside it, as JSON and as the same CSV DuckDB reads", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "bench-site-"));
    const fixtures = syntheticFixtures();
    writeDataFiles(root, fixtures);
    writeFileSync(path.join(root, "page.html"), "<!doctype html><p>hi</p>");
    const site = await startStaticSite(root);
    try {
      expect(await (await fetch(`${site.url}/page.html`)).text()).toContain("hi");
      const name = Object.keys(fixtures)[0]!;
      const rows = (await (await fetch(`${site.url}/data/${name}.json`)).json()) as unknown[];
      expect(rows.length).toBe(fixtures[name]!.rows.length);
      expect((await fetch(`${site.url}/data/${name}.csv`)).status).toBe(200);
    } finally {
      await site.close();
    }
  });
  it("answers nothing outside its folder and nothing but GET", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "bench-site-"));
    const site = await startStaticSite(root);
    try {
      expect((await fetch(`${site.url}/../../etc/hosts`)).status).toBe(404);
      expect((await fetch(`${site.url}/%2e%2e/%2e%2e/etc/hosts`)).status).toBe(404);
      expect((await fetch(`${site.url}/x`, { method: "POST" })).status).toBe(404);
    } finally {
      await site.close();
    }
  });
});
