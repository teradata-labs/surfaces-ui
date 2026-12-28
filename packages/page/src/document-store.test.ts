import fs from "node:fs";
import path from "node:path";
import { analyticsCatalog } from "@surfaces-ui/spec";
import { OFFICE_FONTS, officeLook } from "@surfaces-ui/spec/pptx";
import { THEME_REQUEST_FIELDS, defaultTheme } from "@surfaces-ui/tokens";
import { describe, expect, it } from "vitest";
import { type HeldDocument, type StoreRecords, deckQueryNotes, fromRecords, recordChanges, storeKey, themeFromRecord, toRecords, statusRecord } from "./document-store.js";

const deck: HeldDocument = {
  kind: "deck",
  document: {
    id: "sample",
    title: "Sample",
    catalogId: "urn:surfaces:catalog:analytics:v1",
    a2ui: "1.0",
    slides: [
      { id: "open", layout: "title", title: "How it opens" },
      { id: "close", layout: "title", title: "How it closes", points: [{ title: "One" }] },
    ],
  } as HeldDocument["document"],
  data: { tables: { payers: { rows: [{ payer: "Medicare", rate: 0.19 }] } } },
  pictures: {},
};

describe("a document as records", () => {
  it("is a record for the document, each slide and each table, and reads back the same", () => {
    const records = toRecords(deck);
    expect(Object.keys(records).sort()).toEqual(["doc/main", "parts/close", "parts/open", "tables/payers"]);
    expect(records["doc/main"]).toMatchObject({ kind: "deck", order: ["open", "close"] });
    expect((records["doc/main"]!.head as Record<string, unknown>).slides).toBeUndefined();
    const read = fromRecords(records, analyticsCatalog);
    expect(read && "held" in read && toRecords(read.held)).toEqual(records);
  });

  it("counts a record the store gave back in its own key order, without its empty keys, as unchanged", () => {
    const sorted = (value: unknown): unknown =>
      Array.isArray(value) ? value.map(sorted) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().reverse().map((key) => [key, sorted((value as Record<string, unknown>)[key])])) : value;
    const mine = toRecords(deck);
    const stored = sorted(JSON.parse(JSON.stringify(mine))) as StoreRecords;
    expect(JSON.stringify(stored["parts/open"])).not.toBe(JSON.stringify(mine["parts/open"]));
    expect(recordChanges(stored, { ...mine, "parts/open": { ...mine["parts/open"]!, note: undefined } })).toEqual({ set: [], remove: [] });
  });

  it("writes only the record that changed, and the main record last", () => {
    const before = toRecords(deck);
    const doc = deck.document as { slides: { id: string; layout: string; title: string }[] };
    const retitled = toRecords({ ...deck, document: { ...doc, slides: [{ ...doc.slides[0]!, title: "Reworded" }, doc.slides[1]!] } as HeldDocument["document"] });
    expect(recordChanges(before, retitled)).toEqual({ set: [["parts/open", retitled["parts/open"]]], remove: [] });
    const added = toRecords({ ...deck, document: { ...doc, slides: [...doc.slides, { id: "more", layout: "title", title: "More" }] } as HeldDocument["document"] });
    expect(recordChanges(before, added).set.map(([at]) => at)).toEqual(["parts/more", "doc/main"]);
    const removed = toRecords({ ...deck, document: { ...doc, slides: [doc.slides[0]!] } as HeldDocument["document"], data: { tables: {} } });
    expect(recordChanges(before, removed)).toMatchObject({ remove: ["parts/close", "tables/payers"] });
    // What the page writes about the records is not the document's to remove.
    expect(recordChanges({ ...before, "status/main": { ok: true } }, before).remove).toEqual([]);
  });

  it("writes how the document looks beside whether it can be drawn, and no notes while the records have problems", () => {
    const note = { kind: "cut-off", part: "open", number: 1, item: "title", message: 'Slide 1 ("A"): the title runs past the edge of the slide and is cut off.' };
    expect(statusRecord([], [])).toEqual({ ok: true, problems: [], layout: [], theme: [] });
    // A note never makes the document one that cannot be drawn.
    expect(statusRecord([], [note], ["There is no theme called Plum."])).toEqual({ ok: true, problems: [], layout: [note], theme: ["There is no theme called Plum."] });
    expect(statusRecord(["/order: no part"], [note], ["x"])).toEqual({ ok: false, problems: ["/order: no part"], layout: [], theme: [] });
    expect((statusRecord([], Array.from({ length: 60 }, () => note)).layout as unknown[]).length).toBe(40);
  });

  it("says what is wrong with records that make no document", () => {
    const records: StoreRecords = { ...toRecords(deck) };
    records["parts/stray"] = { id: "stray", value: { id: "stray", layout: "title", title: "Not in the order" } };
    records["doc/main"] = { ...records["doc/main"]!, order: ["open", "close", "gone"] };
    records["parts/open"] = { id: "open", value: { id: "open", layout: "poster", title: "No such layout" } };
    const read = fromRecords(records, analyticsCatalog);
    const problems = read && "problems" in read ? read.problems.join("\n") : "";
    expect(problems).toContain('"order" names "gone"');
    expect(problems).toContain("parts/stray: is not in doc/main's");
    expect(problems).toContain("/slides/0/layout");
    expect(fromRecords({}, analyticsCatalog)).toBeUndefined();
  });

  it("makes any name one segment of a path", () => {
    expect(storeKey("by-payer_2")).toBe("by-payer_2");
    expect(storeKey("a/b c")).toBe("a~2f~b~20~c");
    expect(storeKey("..")).not.toBe("..");
  });

  it("reads the records the documents skill's reference gives as its example", () => {
    const reference = fs.readFileSync(path.resolve(import.meta.dirname, "../../../plugins/surfaces-documents/skills/document-artifacts/reference/documents.md"), "utf8");
    const blocks = [...reference.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => match[1]!);
    const slide = JSON.parse(blocks.find((block) => block.includes('"layout": "free"'))!);
    const table = JSON.parse(blocks.find((block) => block.trimStart().startsWith('{ "name": "payers"'))!);
    const records: StoreRecords = {};
    for (const each of JSON.parse(blocks.at(-1)!.replace('"…as above…"', JSON.stringify(slide.canvas))) as { path: string; body: Record<string, unknown> }[]) records[each.path] = each.body;
    records["tables/payers"] = table;
    const read = fromRecords(records, analyticsCatalog);
    expect(read && "problems" in read ? read.problems : []).toEqual([]);
  });

  it("lists in the reference every theme, font and face the library has, and an example it takes whole", () => {
    const reference = fs.readFileSync(path.resolve(import.meta.dirname, "../../../plugins/surfaces-documents/skills/document-artifacts/reference/documents.md"), "utf8");
    const section = reference.slice(reference.indexOf("## A theme"), reference.indexOf("## Tables"));
    for (const name of [...THEME_REQUEST_FIELDS.presets, ...THEME_REQUEST_FIELDS.fonts, ...THEME_REQUEST_FIELDS.displays, ...THEME_REQUEST_FIELDS.chartTones]) expect(section, name).toContain(`\`${name}\``);
    for (const [font, face] of Object.entries(OFFICE_FONTS)) expect(section, font).toContain(`\`${font}\` ${face}`);
    const [example, brand] = [...section.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]!));
    expect(officeLook(example, defaultTheme, "light").problems).toEqual([]);
    // The brand's theme it gives is one the page takes, readable in both modes.
    const read = themeFromRecord("themes/acme", brand);
    expect("problem" in read ? read.problem : "").toBe("");
  });

  it("reads a brand's theme kept with the document, and writes it back where and as it was", () => {
    const brand = { name: "Acme", theme: { light: { background: "#FFFDF8", text: "#1B1B1B", accent: "#0B6E4F" }, font: "serif", radius: 4 } };
    const faint = { name: "Faint", theme: { light: { background: "#FFFFFF", text: "#EEEEEE" } } };
    const records: StoreRecords = {
      "doc/main": { kind: "deck", head: { id: "d", title: "Deck", catalogId: analyticsCatalog.id, theme: { preset: "Acme" } }, order: ["one"] },
      "parts/one": { id: "one", value: { id: "one", layout: "title", title: "One" } },
      "themes/acme-brand": brand,
      "themes/bad": faint,
      "themes/ink": { name: "Ink", theme: {} },
    };
    const read = fromRecords(records, analyticsCatalog);
    if (!read || "problems" in read) throw new Error("not read");
    const [acme] = read.held.themes!;
    expect(acme!.theme).toMatchObject({ name: "Acme", font: "serif", radius: 4, light: { background: "#FFFDF8", accent: "#0B6E4F" } });
    // What it leaves out is the default theme's, and its chart colours are worked out from its own accent.
    expect(acme!.theme.dark).toEqual(defaultTheme.dark);
    expect(acme!.theme.charts).not.toEqual(defaultTheme.charts);
    // One that could not be read, or that takes a built-in theme's name, never stops the document, and is said.
    expect(read.held.themeProblems).toEqual([expect.stringContaining("themes/bad: its light text"), expect.stringContaining('themes/ink: "Ink" is already the name of a built-in theme')]);
    // The document's theme may name it, in the file too.
    expect(officeLook({ preset: "Acme" }, defaultTheme, "light", { themes: [acme!.theme] })).toMatchObject({ problems: [], font: "Cambria", colors: { background: "FFFDF8" } });
    // Saving rewrites none of them: not the one in use, and not the ones someone is still fixing.
    const written = toRecords(read.held);
    expect(written["themes/acme-brand"]).toEqual(brand);
    expect(written["themes/bad"]).toEqual(faint);
    const changes = recordChanges(records, written);
    expect([...changes.set.map(([path]) => path), ...changes.remove].filter((path) => path.startsWith("themes/"))).toEqual([]);
  });

  it("keeps a report's components with the document and its blocks apart", () => {
    const report: HeldDocument = {
      kind: "report",
      document: {
        id: "note",
        title: "A note",
        catalogId: "urn:surfaces:catalog:analytics:v1",
        a2ui: "1.0",
        blocks: [
          { id: "summary", kind: "heading", text: "Summary" },
          { id: "words", kind: "text", text: "It went **well**." },
        ],
        components: [],
      } as HeldDocument["document"],
      data: { tables: {} },
      pictures: {},
    };
    const records = toRecords(report);
    expect(records["doc/main"]).toMatchObject({ kind: "report", order: ["summary", "words"], head: { components: [] } });
    const read = fromRecords(records, analyticsCatalog);
    expect(read && "held" in read && read.held.document).toEqual(report.document);
  });

  it("notes a query over the document's tables that the page does not run", () => {
    const part = (id: string, sql: string, sourceId = "page") => ({ id, component: "DataGrid", sourceId, sql });
    const deck = {
      id: "d",
      title: "D",
      catalogId: analyticsCatalog.id,
      slides: [
        { id: "open", layout: "title", title: "Open" },
        { id: "margin", layout: "free", title: "Margin", canvas: { id: "margin", title: "Margin", catalogId: analyticsCatalog.id, width: 960, height: 540, items: [], components: [part("whole", 'select * from "margins";'), part("some", "SELECT category, margin_pct FROM margins"), part("gone", "SELECT * FROM returns"), part("lake", "SELECT a FROM b", "lake")] } },
      ],
    } as unknown as Parameters<typeof deckQueryNotes>[0];
    const notes = deckQueryNotes(deck, { margins: [] });
    expect(notes.map((note) => [note.kind, note.part, note.number, note.item])).toEqual([["query", "margin", 2, "some"], ["query", "margin", 2, "gone"]]);
    expect(notes[0]!.message).toContain('Write "SELECT * FROM <table>" and nothing else');
    expect(notes[1]!.message).toContain('the table "returns", which the document does not have');
  });
});
