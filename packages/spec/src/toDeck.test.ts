import { type PageDocument, type ReportDocument, validateDeck } from "@surfaces-ui/document";
import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import { deckToPptx } from "./pptx.js";
import { deckFromPage, deckFromReport } from "./toDeck.js";

const chart = (id: string, label: string) => ({ id, component: "Chart", sourceId: "page", sql: "SELECT * FROM sales", type: "bar", x: "category", y: [{ column: "revenue" }], label });
const stat = (id: string, label: string, value: string, delta?: string) => ({ id, component: "Stat", label, value, ...(delta ? { delta } : {}) });

const report: ReportDocument = {
  id: "year",
  title: "2025 retail year in review",
  subtitle: "For the leadership team.",
  author: "Analytics",
  date: "January 2026",
  catalogId: analyticsCatalog.id,
  theme: { preset: "harbor" },
  blocks: [
    { id: "h-results", kind: "heading", text: "Results", level: 1 },
    { id: "t-results", kind: "text", text: "Revenue reached **$7.28M** on 11,034 completed orders." },
    { id: "f-numbers", kind: "figure", component: "numbers" },
    { id: "h-categories", kind: "heading", text: "Footwear leads revenue", level: 2 },
    { id: "t-categories", kind: "text", text: "Every category keeps about half as margin.\n\n- Footwear: a fifth more than Electronics\n- Margins are level across categories\n- Sports is smallest\n- A fourth line that is left off the slide" },
    { id: "f-categories", kind: "figure", component: "by-category", caption: "Revenue by category" },
    { id: "f-trend", kind: "figure", component: "trend", caption: "Revenue by month" },
    { id: "b", kind: "break" },
    { id: "h-next", kind: "heading", text: "What to do next", level: 1 },
    { id: "t-next", kind: "text", text: "1. Protect store trading: it is 70% of revenue\n2. Keep footwear stocked\n3. Cut avoidable returns" },
  ],
  components: [{ id: "numbers", component: "Row", children: ["revenue", "orders"] }, stat("revenue", "Revenue", "$7.28M", "Completed orders"), stat("orders", "Orders", "11,034"), chart("by-category", "Revenue by category"), chart("trend", "Revenue by month")],
};

describe("a report or a dashboard as a deck", () => {
  it("reads links and pictures as their words, and a long run of brackets in no time", () => {
    const made = deckFromReport({ ...report, blocks: [{ id: "h", kind: "heading", text: "See [the plan](https://example.com/a) and ![a chart](one.png) [not a link]" }, { id: "t", kind: "text", text: `${"![](".repeat(20000)} done` }] });
    expect(made.slides[1]).toMatchObject({ id: "see-the-plan-and-a-chart-not-a-link", title: "See the plan and a chart [not a link]" });
  });

  it("turns a report into slides a deck accepts: a title, its numbers, a slide for each figure and one for words alone", () => {
    const deck = deckFromReport(report);
    expect(validateDeck(deck, analyticsCatalog)).toEqual([]);
    expect(deck).toMatchObject({ id: "year-deck", title: report.title, theme: { preset: "harbor" } });
    expect(deck.slides.map((slide) => [slide.layout, slide.title])).toEqual([
      ["title", "2025 retail year in review"],
      ["stats", "Results"],
      ["figure", "Footwear leads revenue"],
      ["figure", "Revenue by month"],
      ["title", "What to do next"],
    ]);
    expect(deck.slides[0]).toMatchObject({ tone: "accent", text: "For the leadership team. Analytics, January 2026" });
    // The numbers are tiles with the words over them as plain text; Markdown marks are not carried onto a slide.
    expect(deck.slides[1]).toMatchObject({ text: "Revenue reached $7.28M on 11,034 completed orders.", stats: [{ label: "Revenue", value: "$7.28M", note: "Completed orders" }, { label: "Orders", value: "11,034" }] });
    // A figure takes the words before it: the paragraph as its text and up to three of the list's lines beside it.
    expect(deck.slides[2]).toMatchObject({ section: "Results", text: "Every category keeps about half as margin.", list: "bullets", figure: [{ id: "by-category" }] });
    expect((deck.slides[2] as { points: unknown[] }).points).toEqual([{ title: "Footwear", text: "a fifth more than Electronics" }, { title: "Margins are level across categories" }, { title: "Sports is smallest" }]);
    expect(deck.slides[4]).toMatchObject({ list: "numbered", points: [{ title: "Protect store trading", text: "it is 70% of revenue" }, { title: "Keep footwear stocked" }, { title: "Cut avoidable returns" }] });
  });

  it("writes that deck as a PowerPoint file with its charts as charts", async () => {
    const rows = { sales: [{ category: "Footwear", revenue: 1200 }, { category: "Home", revenue: 900 }] };
    const result = await deckToPptx(deckFromReport(report), analyticsCatalog, { rows: async () => rows.sales });
    expect(result.charted.map((each) => each.item)).toEqual(["by-category", "trend"]);
    expect(result.leftOut).toEqual([]);
  });

  it("reads a dashboard from its root: rows of numbers as one slide of tiles, each chart a slide under its heading", () => {
    const page: PageDocument = {
      id: "sales",
      title: "Sales overview",
      description: "This quarter, all regions.",
      catalogId: analyticsCatalog.id,
      components: [
        { id: "root", component: "Column", children: ["heading", "tiles", "more", "h-category", "grid"] },
        { id: "heading", component: "Text", text: "Sales overview", variant: "h1" },
        { id: "tiles", component: "Row", children: ["revenue", "orders"] },
        { id: "more", component: "Row", children: ["margin"] },
        stat("revenue", "Revenue", "$7.28M"),
        stat("orders", "Orders", "11,034"),
        stat("margin", "Margin", "49.7%"),
        { id: "h-category", component: "Text", text: "By category", variant: "h2" },
        { id: "grid", component: "Grid", columns: 2, children: ["by-category", "card"] },
        chart("by-category", "Revenue by category"),
        { id: "card", component: "Card", child: "trend" },
        chart("trend", "Revenue by month"),
      ],
    };
    const deck = deckFromPage(page);
    expect(validateDeck(deck, analyticsCatalog)).toEqual([]);
    expect(deck.slides.map((slide) => [slide.layout, slide.title])).toEqual([
      ["title", "Sales overview"],
      ["stats", "Sales overview"],
      ["figure", "By category"],
      ["figure", "Revenue by month"],
    ]);
    expect(deck.slides[0]).toMatchObject({ text: "This quarter, all regions." });
    expect((deck.slides[1] as { stats: unknown[] }).stats).toHaveLength(3);
    // A card around a chart comes with it, the card first: the figure is what the page showed there.
    expect((deck.slides[3] as { figure: { id: string }[] }).figure.map((part) => part.id)).toEqual(["card", "trend"]);
  });
});
