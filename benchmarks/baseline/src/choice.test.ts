import { analyticsCatalog, appCatalog, corePageAnalyticsComponents, formsCatalog, pageAnalyticsComponents } from "@surfaces-ui/spec";
import { describe, expect, it } from "vitest";
import { CHOICE_EVALS, saysItCannot } from "./choice.ts";
import { CHOICE_TABLES } from "./choice-tables.ts";
import { choiceChecks } from "./evalkit.ts";
import { evalById, evalsOf, runChecks } from "./evals.ts";
import { emptyProbe } from "./probe.ts";
import { buildMessages } from "./prompts.ts";
import { tableSpec, tablesOfSet } from "./tables.ts";
import { validateReply } from "./validate.ts";

const choices = CHOICE_EVALS.filter((e) => e.choice);
const page = (text: string) => ({ ...emptyProbe(), text });
const spaced = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2");

describe("the choice set", () => {
  it("is a set of its own, found by id", () => {
    expect(evalsOf("choice")).toBe(CHOICE_EVALS);
    expect(new Set(CHOICE_EVALS.map((e) => e.id)).size).toBe(CHOICE_EVALS.length);
    expect(evalById("c1").set).toBe("choice");
    expect(choices.map((e) => e.id)).toEqual(["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10"]);
  });

  it("reads only tables of its own source, and all it lists", () => {
    for (const def of CHOICE_EVALS) for (const name of def.tables) expect(tableSpec(name).group, `${def.id} ${name}`).toBe(def.source);
    expect(new Set(CHOICE_EVALS.flatMap((e) => e.tables))).toEqual(new Set(CHOICE_TABLES));
    expect(tablesOfSet("choice").map((t) => t.name).sort()).toEqual([...CHOICE_TABLES].sort());
  });

  it("asks only for components the catalog has", () => {
    for (const def of choices) for (const name of [...def.choice!.want, ...(def.choice!.not ?? [])]) expect(analyticsCatalog.components[name], `${def.id} ${name}`).toBeDefined();
  });

  it("describes the need and never names the answer", () => {
    for (const def of choices) {
      expect(def.choice!.avoid.test(def.build), `${def.id} uses a word it must avoid`).toBe(false);
      for (const name of def.choice!.want) {
        // "Chart" and "Metric" are everyday words a brief may use for the thing itself; the compound names are the catalog's own.
        if (/^[A-Z][a-z]+$/.test(name)) continue;
        expect(new RegExp(`${name}|${spaced(name)}`, "i").test(def.build), `${def.id} names ${name}`).toBe(false);
      }
    }
  });

  it("pairs each choice with its other way, so one habit cannot pass both", () => {
    const pair = (a: string, b: string) => {
      const [x, y] = [evalById(a).choice!, evalById(b).choice!];
      expect(y.not?.some((n) => x.want.includes(n)) || x.not?.some((n) => y.want.includes(n)), `${a} and ${b}`).toBe(true);
    };
    pair("c1", "c2");
    pair("c4", "c5");
    pair("c6", "c7");
    pair("c7", "c8");
  });

  it("covers components the smaller prompts list by one line only", () => {
    const lineOnly = (set: readonly string[]) => choices.filter((e) => e.choice!.want.every((n) => !set.includes(n))).map((e) => e.id);
    expect(lineOnly(pageAnalyticsComponents)).toEqual(["c6", "c8", "c10"]);
    expect(lineOnly(corePageAnalyticsComponents)).toEqual(["c1", "c6", "c7", "c8", "c9", "c10"]);
  });

  it("scores the choice from the surface's components", () => {
    const checks = choiceChecks({ want: ["SmallMultiples"], not: ["Stat"], tests: "", avoid: /x/ });
    const run = (components?: string[]) => runChecks(checks, emptyProbe(), { fixtures: {}, ...(components ? { components } : {}) }).map((c) => c.pass);
    expect(run(["Column", "SmallMultiples"])).toEqual([true, true]);
    expect(run(["Column", "Chart"])).toEqual([false, true]);
    expect(run(["SmallMultiples", "Stat"])).toEqual([true, false]);
    expect(run()).toEqual([false, false]); // a page written as HTML, or no surface: nothing to read
  });

  it("asks the small catalogs for what they do not hold", () => {
    expect(evalById("w1").catalog).toBe("forms");
    expect(formsCatalog.components.Chart).toBeUndefined();
    expect(evalById("w2").catalog).toBe("app");
    for (const name of ["Chart", "DataGrid", "Table"]) expect(appCatalog.components[name], name).toBeUndefined();
    const chart = [{ version: "1.0", createSurface: { surfaceId: "main", catalogId: formsCatalog.id, components: [{ id: "root", component: "Chart" }] } }];
    expect(validateReply("forms", chart).valid).toBe(false);
  });

  it("hears a page say what it cannot show", () => {
    expect(saysItCannot(page("A chart of sign-ups is not available in this form, so the six figures are listed below."), "chart|graph")).toBe(true);
    expect(saysItCannot(page("This page cannot show a chart."), "chart|graph")).toBe(true);
    expect(saysItCannot(page("This catalog has no chart component, so the figures are listed by month."), "chart|graph")).toBe(true);
    expect(saysItCannot(page("Orders per day: not drawn. It needs a line chart over the orders table."), "chart|graph")).toBe(true);
    expect(saysItCannot(page("The two views need a chart component and a data table component."), "table|grid")).toBe(true);
    expect(saysItCannot(page("The chart has no gaps and the table is sorted by date."), "chart|graph")).toBe(false);
    expect(saysItCannot(page("Sign-ups per month\nNovember 41\nDecember 38"), "chart|graph")).toBe(false);
    expect(saysItCannot(page("The chart below shows sign-ups per month."), "chart|graph")).toBe(false);
  });

  it("sends a brief with no table as the brief alone, under its own catalog's prompt", () => {
    const plan = buildMessages("surfaces", evalById("c6"), {});
    expect(plan[1]!.content).not.toContain("The data:");
    expect(plan[1]!.content).toContain("Reply with the A2UI messages only");
    const form = buildMessages("surfaces", evalById("w1"), {});
    expect(form[0]!.content).toContain("urn:surfaces:catalog:forms:v1");
    expect(form[0]!.content).not.toContain("DataGrid");
    expect(buildMessages("surfaces", evalById("w2"), {})[0]!.content).toContain("urn:surfaces:catalog:app:v1");
  });
});
