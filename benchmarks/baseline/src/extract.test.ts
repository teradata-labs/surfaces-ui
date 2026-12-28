import { describe, expect, it } from "vitest";
import { checkHtml, extractHtml, fences, jsonValues, parseA2ui } from "./extract.ts";

const msg = (n: number) => ({ version: "1.0", updateDataModel: { surfaceId: "s", path: "/a", value: n } });

describe("parseA2ui", () => {
  it("reads a json block holding an array", () => {
    const r = parseA2ui(`Here.\n\`\`\`json\n${JSON.stringify([msg(1), msg(2)])}\n\`\`\``);
    expect(r.messages).toHaveLength(2);
    expect(r.error).toBeUndefined();
    expect(r.proseOutside).toBe(true);
    expect(r.unfenced).toBe(false);
  });
  it("reads messages one after another, with strings that hold braces", () => {
    const tricky = { ...msg(2), note: 'a } brace { and " quote' };
    const text = ["```json", JSON.stringify(msg(1)), JSON.stringify(tricky), "```"].join("\n");
    expect(parseA2ui(text).messages).toHaveLength(2);
  });
  it("reads an unfenced reply", () => {
    const r = parseA2ui(JSON.stringify([msg(1)]));
    expect(r.messages).toHaveLength(1);
    expect(r.unfenced).toBe(true);
  });
  it("reports a cut-off reply instead of repairing it", () => {
    const r = parseA2ui(`\`\`\`json\n[${JSON.stringify(msg(1))},{"version":"1.0","updateCom\n\`\`\``);
    expect(r.error).toMatch(/cut off|closed/);
    expect(r.messages.length).toBeGreaterThanOrEqual(0);
  });
  it("reports prose where JSON should be", () => {
    expect(parseA2ui("Sure, here is the page you asked for.").error).toMatch(/Unexpected text/);
    expect(parseA2ui("").error).toBeDefined();
  });
  it("reports invalid JSON", () => {
    expect(jsonValues('{"a": }').error).toMatch(/Not valid JSON/);
  });
});

describe("html", () => {
  const page = "<!doctype html><html><body><script>let a = 1;</script></body></html>";
  it("takes the html block, else the document, else the reply", () => {
    expect(extractHtml(`x\n\`\`\`html\n${page}\n\`\`\`\nbye`).html).toBe(page);
    expect(extractHtml(`Here: ${page}`).html.startsWith("<!doctype")).toBe(true);
    expect(extractHtml("nothing").html).toBe("nothing");
  });
  it("knows a whole document from a broken one", () => {
    expect(checkHtml(extractHtml(`\`\`\`html\n${page}\n\`\`\``))).toMatchObject({ complete: true, jsSyntaxErrors: 0, hasDoctype: true });
    expect(checkHtml(extractHtml(`\`\`\`html\n${page.replace("</html>", "")}\n\`\`\``)).complete).toBe(false);
    expect(checkHtml(extractHtml(`\`\`\`html\n<!doctype html><html><script>var = ;</script></html>\n\`\`\``)).jsSyntaxErrors).toBe(1);
    expect(checkHtml(extractHtml(`\`\`\`html\n${page.slice(0, 40)}`)).complete).toBe(false);
  });
  it("lists the hosts a page loads from", () => {
    const html = `<!doctype html><html><script src="https://cdn.jsdelivr.net/npm/chart.js"></script></html>`;
    expect(checkHtml(extractHtml(html)).externalHosts).toEqual(["cdn.jsdelivr.net"]);
  });
  it("finds fences and their languages", () => {
    expect(fences("```json\n{}\n```\n```html\n<p>\n```").map((f) => f.lang)).toEqual(["json", "html"]);
  });
});
