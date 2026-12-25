import fs from "node:fs";
import path from "node:path";
import { analyticsCatalog } from "@surfaces-ui/spec";
import { describe, expect, it } from "vitest";
import { type HeldDocument, type StoreRecords, fromRecords, recordChanges, storeKey, toRecords } from "./document-store.js";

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
});
