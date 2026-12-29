import { afterEach, describe, expect, it } from "vitest";
import { applyHtmlPatches, checkHtml, htmlAfter } from "./extract.ts";
import { patchRetry } from "./retry.ts";

const page = "```html\n<!doctype html><html><body><h1>Sales</h1><p>One</p><p>Two</p></body></html>\n```";
const block = (search: string, put: string) => `<<<<<<< SEARCH\n${search}\n=======\n${put}\n>>>>>>> REPLACE`;

describe("HTML edits as search and replace blocks", () => {
  afterEach(() => delete process.env.BENCH_HTML_EDITS);

  it("applies each block to the page before it, in order", () => {
    process.env.BENCH_HTML_EDITS = "patch";
    const after = htmlAfter([page, `Done.\n\`\`\`text\n${block("<h1>Sales</h1>", "<h1>Orders</h1>")}\n${block("<p>Two</p>", "<p>Three</p>")}\n\`\`\``, block("Orders", "Returns")]);
    expect(after.html).toContain("<h1>Returns</h1><p>One</p><p>Three</p>");
    expect(checkHtml(after).complete).toBe(true);
  });

  it("applies nothing when a block's search text is not in the page exactly once, and says which", () => {
    const tried = applyHtmlPatches("<p>a</p><p>a</p><b>x</b>", `${block("<b>x</b>", "<b>y</b>")}\n${block("<p>a</p>", "<p>b</p>")}`);
    expect(tried.html).toBe("<p>a</p><p>a</p><b>x</b>");
    expect(tried.failed).toHaveLength(1);
    expect(patchRetry(tried.failed)!.message).toMatch(/Block 2: its SEARCH text is in the page 2 times/);
    process.env.BENCH_HTML_EDITS = "patch";
    const after = htmlAfter([page, block("<h2>Nope</h2>", "")]);
    expect(checkHtml(after)).toMatchObject({ complete: false, patchFailed: 1 });
  });

  it("takes a whole file when an edit sends one, and is the whole file when patches are off", () => {
    const whole = "```html\n<!doctype html><html><body>New</body></html>\n```";
    expect(htmlAfter([page, whole]).html).toContain("New");
    process.env.BENCH_HTML_EDITS = "patch";
    expect(htmlAfter([page, whole]).html).toContain("New");
  });
});
