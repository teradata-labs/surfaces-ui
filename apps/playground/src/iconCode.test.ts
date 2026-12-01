import { ICON_NAMES } from "@surfaces-ui/icons";
import * as exported from "@surfaces-ui/icons";
import { ICONS } from "@surfaces-ui/icons/all";
import { type JsonRenderSpec, type SurfaceMessage, analyticsCatalog, applyMessages, fromJsonRender } from "@surfaces-ui/spec";
import { analyticsMarkup, markupComponents } from "@surfaces-ui/spec/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { iconCode, iconExport, iconPage } from "./iconCode.js";

const only = (name: (typeof ICON_NAMES)[number], form: "a2ui" | "json-render" | "jsx" | "svg") => iconCode(ICONS[name], form)[0]!.code;

describe("the code shown for an icon", () => {
  it("is A2UI the catalog takes, for every icon, and the json-render and JSX text read back as the same component", () => {
    for (const name of ICON_NAMES) {
      const message = JSON.parse(only(name, "a2ui")) as SurfaceMessage & { updateComponents: { components: unknown[] } };
      expect(analyticsCatalog.validateMessage(message), name).toEqual([]);
      const { components } = message.updateComponents;
      expect(components, name).toEqual(iconPage(name).components);

      const read = applyMessages({}, fromJsonRender(JSON.parse(only(name, "json-render")) as JsonRenderSpec, analyticsCatalog)).main!;
      expect(Object.values(read.components), name).toEqual(components);

      // The element as it is written: its attributes, read from the text.
      const tag = /<Ui\.(\w+)([^>]*?)\/>/.exec(only(name, "jsx"))!;
      const props = Object.fromEntries([...tag[2]!.matchAll(/(\w+)=(?:"([^"]*)"|\{(\d+)\})/g)].map(([, key, text, number]) => [key, number ? Number(number) : text]));
      expect(markupComponents(createElement(analyticsMarkup[tag[1] as "Icon"], props)).components, name).toEqual(components);
    }
  });

  it("names an export that is that icon, and writes its whole drawing as SVG", () => {
    for (const name of ICON_NAMES) {
      expect((exported as Record<string, unknown>)[iconExport(name)], name).toBe(ICONS[name]);
      const [one, byName] = iconCode(ICONS[name], "react");
      expect(one!.code).toContain(`import { Icon, ${iconExport(name)} }`);
      expect(byName!.code).toContain(`ICONS["${name}"]`);
      const svg = only(name, "svg");
      expect(svg.match(/^ {2}</gm), name).toHaveLength(ICONS[name].nodes.length);
      expect(svg).toContain('stroke-width="1.6"');
    }
  });
});
