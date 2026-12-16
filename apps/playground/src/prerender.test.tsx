import { describe, expect, it } from "vitest";
import { prerenderSite } from "./prerender.js";

const shell = `<!doctype html><html><head><title>Surfaces UI</title><script type="module" src="/assets/app.js"></script></head><body><div id="root"></div></body></html>`;
const docs = {
  "getting-started.md": "# Getting started\n\nInstall the packages and draw your first grid. See [styling](styling.md) and the [Chart](catalog/components/Chart.md).\n",
  "styling.md": "<!-- Generated -->\n# Styling\n\nThe theme & its `--sf-*` variables.\n",
  "plan.md": "# The plan\n\nNot a guide.\n",
  "catalog/components/Chart.md": "# Chart\n\nA chart over a SQL query <with> aggregates.\n",
};
const site = (base = "/") => prerenderSite({ shell, docs, siteUrl: `https://example.test${base}`, base });

describe("prerenderSite", () => {
  it("writes a page for every area, guide and component, and none for the plan", () => {
    const files = site();
    for (const file of ["index.html", "chat/index.html", "catalog/index.html", "catalog/Chart/index.html", "docs/index.html", "docs/getting-started/index.html", "docs/styling/index.html"]) expect(files[file], file).toBeDefined();
    expect(files["docs/plan/index.html"]).toBeUndefined();
    // `/view/` opens without a 404 first, but is not for search engines: not indexed, not in the sitemap.
    expect(files["view/index.html"]).toContain('<meta name="robots" content="noindex" />');
    expect(files["sitemap.xml"]).not.toContain("/view/");
  });

  it("gives each page its own title, description, canonical address and preview", () => {
    const page = site()["catalog/Chart/index.html"]!;
    expect(page).toContain("<title>Chart component · Surfaces UI</title>");
    expect(page).toContain('<meta name="description" content="A chart over a SQL query &lt;with&gt; aggregates." />');
    expect(page).toContain('<link rel="canonical" href="https://example.test/catalog/Chart/" />');
    expect(page).toContain('<meta property="og:image" content="https://example.test/og.jpg" />');
    expect(page).toContain('<script type="module" src="/assets/app.js"></script>');
  });

  it("asks for no index on every page of a copy served away from the site's address, and names the real address", () => {
    const files = prerenderSite({ shell, docs, siteUrl: "https://example.test/", base: "/copy/", noindex: true });
    for (const file of ["index.html", "catalog/Chart/index.html", "docs/styling/index.html", "404.html", "view/index.html"]) expect(files[file], file).toContain('<meta name="robots" content="noindex" />');
    expect(files["catalog/Chart/index.html"]).toContain('<link rel="canonical" href="https://example.test/catalog/Chart/" />');
    expect(files["sitemap.xml"]).toContain("<loc>https://example.test/catalog/Chart/</loc>");
    // The site itself, served at its own address, is indexed.
    expect(site()["catalog/Chart/index.html"]).not.toContain("noindex");
  });

  it("hides the plain words where JavaScript runs, before the first paint, and keeps them in the file", () => {
    const page = site()["docs/getting-started/index.html"]!;
    const hide = page.indexOf('document.documentElement.classList.add("sf-scripted")');
    expect(hide).toBeGreaterThan(-1);
    expect(hide).toBeLessThan(page.indexOf("<body>"));
    expect(page).toContain(".sf-scripted .prerender{display:none}");
    expect(page).toContain("Install the packages and draw your first grid.");
  });

  it("puts the guide's words in the page, with links to other pages of the site, and leaves editors' notes out", () => {
    const files = site("/sub/");
    const guide = files["docs/getting-started/index.html"]!;
    expect(guide).toContain("Install the packages and draw your first grid.");
    expect(guide).toContain('href="https://example.test/sub/docs/styling/"');
    expect(guide).toContain('href="https://example.test/sub/catalog/Chart/"');
    expect(guide).toContain('href="/sub/chat/"');
    expect(files["docs/styling/index.html"]).not.toContain("Generated");
  });

  it("lists every page but the plain /docs/ in the sitemap, and keeps the 404 out of search", () => {
    const files = site();
    expect(files["sitemap.xml"]).toContain("<loc>https://example.test/catalog/Chart/</loc>");
    expect(files["sitemap.xml"]).not.toContain("<loc>https://example.test/docs/</loc>");
    expect(files["robots.txt"]).toContain("Sitemap: https://example.test/sitemap.xml");
    expect(files["404.html"]).toContain('<meta name="robots" content="noindex" />');
    expect(files["404.html"]).not.toContain("canonical");
  });

  it("describes the site to search engines on the home page", () => {
    const home = site()["index.html"]!;
    const json = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(home)![1]!);
    expect(json["@graph"].map((item: { "@type": string }) => item["@type"])).toEqual(["WebSite", "SoftwareSourceCode"]);
  });
});

describe("guideText", () => {
  it("leaves no editors' note behind, even one that rejoins once another is taken out", async () => {
    const { guideText } = await import("./guides.js");
    expect(guideText("<!-- a -->Text")).toBe("Text");
    expect(guideText("<!<!-- x -->-- hidden -->Text")).toBe("Text");
  });
});
