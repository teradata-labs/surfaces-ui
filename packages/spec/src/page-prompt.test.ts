import { describe, expect, it } from "vitest";
import { analyticsCatalog, corePageAnalyticsComponents, pageAnalyticsComponents, specialistPageComponents } from "./analytics.js";
import { catalogPrompt } from "./index.js";

describe("the page prompt for an agent that can look a component up", () => {
  const full = catalogPrompt(analyticsCatalog, { components: pageAnalyticsComponents });
  const core = catalogPrompt(analyticsCatalog, { components: corePageAnalyticsComponents });

  it("writes every page component but the specialists, which it lists by one line", () => {
    expect([...corePageAnalyticsComponents, ...specialistPageComponents].sort()).toEqual([...pageAnalyticsComponents].sort());
    for (const name of specialistPageComponents) {
      expect(full).toContain(`\n### ${name}\n`);
      expect(core).not.toContain(`\n### ${name}\n`);
      expect(core.slice(core.indexOf("## More components"))).toContain(`- \`${name}\`:`);
    }
    expect(core).toContain("\n### Chart\n");
  });

  it("is at least a sixth shorter", () => {
    expect(core.length).toBeLessThan(full.length * (5 / 6));
  });
});
