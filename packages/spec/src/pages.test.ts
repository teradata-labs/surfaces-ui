import { describe, expect, it } from "vitest";
import { catalogPrompt } from "@surfaces-ui/document";
import { analyticsCatalog } from "./analytics.js";
import { landingPageComponents, pagesCatalog } from "./pages.js";
import { siteCatalog } from "./site.js";
import { pagesRenderers } from "./react/site.js";

describe("the pages catalog", () => {
  it("holds every component of the site and analytics catalogs", () => {
    for (const name of [...siteCatalog.names, ...analyticsCatalog.names]) expect(pagesCatalog.names).toContain(name);
  });

  it("has a renderer for every component", () => {
    expect(pagesCatalog.names.filter((name) => !pagesRenderers[name])).toEqual([]);
  });

  it("writes a landing page's components in full and the rest by one line", () => {
    const prompt = catalogPrompt(pagesCatalog, { components: landingPageComponents });
    expect(prompt).toContain("### Hero");
    expect(prompt).toContain("### Chart");
    expect(prompt).not.toContain("### PivotTable");
    expect(prompt).toContain("PivotTable");
    expect(prompt.length).toBeLessThan(catalogPrompt(pagesCatalog).length / 2);
  });
});
