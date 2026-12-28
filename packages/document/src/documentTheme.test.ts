import { describe, expect, it } from "vitest";
import { type DeckDocument, type ReportDocument, checkedTheme, defineCatalog, editDeck, editReport } from "./index.js";

const catalog = defineCatalog({ id: "urn:test:catalog:v1", title: "Test", description: "A catalog with nothing in it.", components: {} });
const deck: DeckDocument = { id: "d", title: "Deck", catalogId: catalog.id, slides: [{ id: "one", layout: "title", title: "One" }] };
const report: ReportDocument = { id: "r", title: "Report", catalogId: catalog.id, blocks: [{ id: "h", kind: "heading", text: "Summary" }], components: [] };

describe("the theme of a deck or report", () => {
  it("is set whole, and taken away by setting nothing", () => {
    const themed = editDeck(deck, [{ op: "theme", theme: { preset: "Berry", accent: "#E4572E", font: "serif" } }], catalog);
    expect(themed.issues).toEqual([]);
    expect(themed.deck.theme).toEqual({ preset: "Berry", accent: "#E4572E", font: "serif" });
    // The whole request replaces what was there: the accent is gone, not kept.
    expect(editDeck(themed.deck, [{ op: "theme", theme: { preset: "Moss", accent: undefined } }], catalog).deck.theme).toEqual({ preset: "Moss" });
    expect("theme" in editDeck(themed.deck, [{ op: "theme" }], catalog).deck).toBe(false);
    expect(editReport(report, [{ op: "theme", theme: { preset: "Broadsheet" } }], catalog).report.theme).toEqual({ preset: "Broadsheet" });
  });

  it("refuses a theme that names no theme or gives no colour, and keeps the one it had", () => {
    const themed = editDeck(deck, [{ op: "theme", theme: { preset: "Berry" } }], catalog).deck;
    const named = editDeck(themed, [{ op: "theme", theme: { preset: "Plum" } }], catalog);
    expect(named.issues[0]?.message).toContain("There is no theme called Plum");
    expect(named.deck.theme).toEqual({ preset: "Berry" });
    const faint = editReport(report, [{ op: "theme", theme: { accent: "orange" } }], catalog);
    expect(faint.issues).toHaveLength(1);
    expect(faint.report.theme).toBeUndefined();
  });

  it("keeps an accent too faint for a background as it was asked for, since a theme moves it and does not refuse it", () => {
    const white = editDeck(deck, [{ op: "theme", theme: { accent: "#FFFFFF" } }], catalog);
    expect(white.issues).toEqual([]);
    expect(white.deck.theme).toEqual({ accent: "#FFFFFF" });
    expect(editReport(report, [{ op: "theme", theme: { preset: "Ink", accent: "#FFFFFF" } }], catalog).report.theme).toEqual({ preset: "Ink", accent: "#FFFFFF" });
    // What was moved is said apart from what is refused, for an editor to show.
    expect(checkedTheme({ accent: "#FFFFFF" })).toEqual({ theme: { accent: "#FFFFFF" }, problems: [], adjusted: ["That accent is too faint against the light background, so #8F8F8F is used in its place there."] });
    expect("adjusted" in checkedTheme({ accent: "#E4572E" })).toBe(false);
    // With something refused beside it, the request is refused whole and only the refusal is given.
    expect(checkedTheme({ preset: "Plum", accent: "#FFFFFF" })).toEqual({ problems: [expect.stringContaining("There is no theme called Plum")] });
  });

  it("refuses a chart tone on a theme whose accent is a grey, and says why", () => {
    const mono = editDeck(deck, [{ op: "theme", theme: { preset: "Mono", chartTone: "muted" } }], catalog);
    expect(mono.issues[0]?.message).toContain("accent is a grey");
    expect(mono.deck.theme).toBeUndefined();
    expect(editDeck(deck, [{ op: "theme", theme: { preset: "Atlas", chartTone: "ink" } }], catalog).issues).toEqual([]);
  });
});
