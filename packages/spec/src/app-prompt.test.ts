import { describe, expect, it } from "vitest";
import { analyticsCatalog, commonAnalyticsComponents } from "./analytics.js";
import { appAgentPrompt } from "@surfaces-ui/document";
import { parseApp, validateApp } from "@surfaces-ui/document";

describe("appAgentPrompt", () => {
  const prompt = appAgentPrompt(analyticsCatalog, { dialect: "DuckDB", dataTools: true, components: commonAnalyticsComponents });

  it("holds an example app that passes validateApp, so a model copying it starts from a working app", () => {
    const json = /## Example\n\n```json\n(.+)\n```/.exec(prompt)?.[1];
    expect(json).toBeTruthy();
    const parsed = parseApp(JSON.parse(json!));
    expect("app" in parsed && validateApp(parsed.app, analyticsCatalog)).toEqual([]);
  });

  it("names the tool, the routes and the binding rules, with the trimmed catalog", () => {
    expect(prompt).toContain("`write_app`");
    expect(prompt).toContain("/@event/key");
    expect(prompt).toContain('"@path": "/@route/id"');
    expect(prompt).toContain("Never put a value from the address or the state into SQL text.");
    expect(prompt).toContain("## More components");
  });

  // What live models were refused for most (docs/evals/app-generation.md): a table 80 pixels tall, and a filter list kept in the address.
  it("says the two rules live models were refused for, and the refusals say how to correct them", () => {
    expect(prompt).toContain("`height` is in pixels, 160 at the least");
    expect(prompt).toContain("- `height` (optional): integer, 160 to 1200");
    expect(prompt).toContain("Only a string, number or boolean can be kept in the address");
    expect(prompt).toContain("An app only reads data.");
    const json = /## Example\n\n```json\n(.+)\n```/.exec(prompt)![1]!;
    const app = JSON.parse(json);
    app.state.filters.keep = "url";
    app.pages[0].page.components[2].height = 80;
    const parsed = parseApp(app);
    const messages = "app" in parsed ? validateApp(parsed.app, analyticsCatalog).map((p) => p.message) : [];
    expect(messages).toContain('Only a string, number or boolean can be kept in the address. Keep a list with `"session"`, or declare one string value for each choice a link should carry.');
    expect(messages).toContain("A height is in pixels, from 160 to 1200. Leave it out for the usual height.");
  });
});
