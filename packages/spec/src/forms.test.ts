import { describe, expect, it } from "vitest";
import { analyticsCatalog, basicsCatalog, catalogPrompt, FORM_FUNCTIONS, formsCatalog, surfaceAgentPrompt } from "./index.js";

const message = (components: unknown[]) => ({ version: "1.0", updateComponents: { surfaceId: "main", components } });
const form = { ...analyticsCatalog.components.Form!.example, id: "form" };

describe("formsCatalog", () => {
  it("holds a form and layout, meaning what they mean in the basics", () => {
    expect(formsCatalog.names).toEqual(["Text", "Row", "Column", "Card", "Form"]);
    for (const name of formsCatalog.names) expect(formsCatalog.components[name]).toBe(basicsCatalog.components[name]);
  });

  it("accepts the catalog's own form example", () => {
    expect(formsCatalog.validateMessage(message([{ id: "root", component: "Column", children: ["form"] }, form]))).toEqual([]);
  });

  it("refuses a component it does not hold, and names what it does", () => {
    const [problem] = formsCatalog.validateMessage(message([{ id: "root", component: "Chart", sourceId: "retail", sql: "SELECT 1" }]));
    expect(problem?.message).toBe('Unknown component "Chart". Available: Text, Row, Column, Card, Form.');
  });

  it("refuses a field type a form does not have, and says which it has", () => {
    const [problem] = formsCatalog.validateMessage(message([{ ...form, id: "root", fields: [{ name: "email", label: "Email", type: "email" }] }]));
    expect(problem?.path).toBe("/updateComponents/components/0/fields/0/type");
    expect(problem?.message).toContain('"choice"');
  });
});

describe("a prompt for a small catalog", () => {
  const prompt = surfaceAgentPrompt(formsCatalog, { draw: "fence", functions: FORM_FUNCTIONS });

  it("is a tenth of the analytics prompt or less", () => {
    expect(prompt.length).toBeLessThan(surfaceAgentPrompt(analyticsCatalog, { draw: "fence" }).length / 10);
  });

  it("has no rules for charts or SQL, which the catalog does not hold", () => {
    expect(prompt).not.toContain("## Charts");
    expect(prompt).not.toContain("## Data");
    expect(prompt).not.toMatch(/\bsql\b/i);
  });

  it("describes only the functions asked for", () => {
    expect(prompt).toContain("- `setValue`, args");
    for (const name of ["formatCurrency", "navigate", "openUrl", "run"]) expect(prompt).not.toContain(`- \`${name}\`, args`);
  });

  it("writes the Form in full", () => {
    expect(prompt).toContain("### Form");
    expect(prompt).toContain("visibleWhen");
  });

  it("still tells a catalog with queries and charts their rules", () => {
    const full = surfaceAgentPrompt(analyticsCatalog);
    expect(full).toContain("## Charts");
    expect(full).toContain("- Every `sql` is one read-only SELECT");
    expect(full).toContain("- Use only the tables and columns you are told about.");
  });
});

describe("catalogPrompt functions", () => {
  it("describes every function when none are named", () => {
    const all = catalogPrompt(formsCatalog);
    for (const name of Object.keys(formsCatalog.functions)) expect(all).toContain(`- \`${name}\`, args`);
  });

  it("with none, has no Functions section and no rule that points to one", () => {
    const none = catalogPrompt(formsCatalog, { functions: [] });
    expect(none).not.toContain("## Functions");
    expect(none).not.toContain("see Functions");
    expect(none).toContain("sends an event back to you");
  });

  it("with one that computes a value, does not say a control can run a function", () => {
    const one = catalogPrompt(formsCatalog, { functions: ["formatNumber"] });
    expect(one).toContain("- `formatNumber`, args");
    expect(one).not.toContain("runs a function that acts");
  });
});
