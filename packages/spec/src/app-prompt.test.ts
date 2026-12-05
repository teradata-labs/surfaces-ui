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
});
