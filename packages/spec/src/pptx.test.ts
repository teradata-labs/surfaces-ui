import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import type { DeckDocument } from "@surfaces-ui/document";
import { deckToPptx, zip } from "./pptx.js";

/** The files of a zip written without compression, by name. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  const decoder = new TextDecoder();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const name = view.getUint16(at + 26, true);
    out.set(decoder.decode(bytes.subarray(at + 30, at + 30 + name)), decoder.decode(bytes.subarray(at + 30 + name, at + 30 + name + size)));
    at += 30 + name + size;
  }
  return out;
}

const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
const deck: DeckDocument = {
  id: "d",
  title: "A deck & more",
  catalogId: analyticsCatalog.id,
  slides: [
    { id: "open", layout: "title", title: "Hello <world>", section: "Start", text: "Some words.", points: [{ title: "One", text: "First." }, { title: "Two" }], notes: "Say hello.\nThen go on." },
    { id: "shot", layout: "media", title: "A picture", media: { src: "one", alt: "What it shows" } },
    {
      id: "live",
      layout: "free",
      title: "Live",
      canvas: {
        id: "live",
        title: "Live",
        catalogId: analyticsCatalog.id,
        width: 960,
        height: 540,
        items: [
          { id: "s1", x: 40, y: 40, w: 200, h: 80 },
          { id: "why", x: 40, y: 140, w: 300, h: 200 },
          { id: "chart", x: 400, y: 140, w: 500, h: 300 },
          { id: "again", x: 40, y: 360, w: 100, h: 100 },
        ],
        components: [
          { id: "s1", component: "Stat", label: "Rate", value: "21.6%" },
          { id: "why", component: "Markdown", text: "**Why**\n\n- one\n- two *really*" },
          { id: "chart", component: "Chart", sourceId: "page", sql: "SELECT 1", type: "bar", x: "a", y: [{ column: "b", aggregate: "sum" }] },
          { id: "again", component: "Image", src: "one", alt: "Again", fit: "cover" },
        ],
      },
    },
  ],
};

describe("a deck as a PowerPoint file", () => {
  it("writes a slide for each slide, with its words as text and its notes", async () => {
    const { file, leftOut } = await deckToPptx(deck, analyticsCatalog);
    const files = unzip(file);
    expect([...files.keys()][0]).toBe("[Content_Types].xml");
    expect(files.get("ppt/presentation.xml")).toContain('<p:sldSz cx="12192000" cy="6858000"/>');
    expect([...files.keys()].filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))).toHaveLength(3);
    const first = files.get("ppt/slides/slide1.xml")!;
    // What a person typed is escaped, and each thing is a shape of its own.
    expect(first).toContain("<a:t>Hello &lt;world&gt;</a:t>");
    for (const words of ["Start", "Some words.", "One", "First.", "Two"]) expect(first).toContain(`<a:t>${words}</a:t>`);
    expect(first.match(/<p:sp>/g)).toHaveLength(7);
    // A title slide's headline is five hundredths of the slide's width: 48 points.
    expect(first).toContain('sz="4800" b="1"');
    expect(files.get("ppt/notesSlides/notesSlide1.xml")).toContain("<a:t>Say hello.</a:t>");
    expect(files.get("ppt/slides/_rels/slide1.xml.rels")).toContain("notesSlides/notesSlide1.xml");
    expect(files.has("ppt/notesSlides/notesSlide2.xml")).toBe(false);
    // With no pictures from the host, each is an outline that says what it shows; so is the chart.
    expect(leftOut.map((each) => [each.slide, each.item])).toEqual([["shot", "picture"], ["live", "chart"], ["live", "again"]]);
    expect(files.get("ppt/slides/slide2.xml")).toContain("<a:t>What it shows</a:t>");
  });

  it("puts in the host's pictures once, and its pictures of what has no shape", async () => {
    const { file, leftOut, pictured } = await deckToPptx(deck, analyticsCatalog, {
      image: (name) => (name === "one" ? { bytes: PNG, type: "png", width: 200, height: 100 } : undefined),
      snapshot: (_slide, item) => (item === "chart" ? { bytes: new Uint8Array([137, 80, 78, 71, 9]), type: "png", width: 500, height: 300 } : undefined),
      colors: { background: "101418", text: "F5F5F5" },
    });
    const files = unzip(file);
    expect(leftOut).toEqual([]);
    expect(pictured).toEqual([{ slide: "live", item: "chart", component: "Chart" }]);
    expect([...files.keys()].filter((name) => name.startsWith("ppt/media/"))).toEqual(["ppt/media/image1.png", "ppt/media/image2.png"]);
    // All of a picture twice as wide as tall, in the room a picture slide gives it: as wide as the room, in its middle.
    const shot = files.get("ppt/slides/slide2.xml")!;
    const [, cx, cy] = /<p:pic>.*?<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(shot)!;
    expect(Number(cx) / Number(cy)).toBeCloseTo(2, 2);
    const live = files.get("ppt/slides/slide3.xml")!;
    // A picture that fills a square is cut a quarter from each side.
    expect(live).toContain('<a:srcRect l="25000" t="0" r="25000" b="0"/>');
    expect(live).toContain('<a:t>21.6%</a:t>');
    expect(live).toContain('b="1" dirty="0"><a:solidFill><a:srgbClr val="F5F5F5"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>Why</a:t>');
    expect(live).toContain('i="1"');
    expect(live.match(/<a:buChar/g)).toHaveLength(2);
    expect(files.get("ppt/slideMasters/slideMaster1.xml")).toContain('<a:srgbClr val="101418"/>');
  });

  it("writes a zip any program reads", () => {
    const bytes = zip([["a.txt", "hello"]]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // The checksum of "hello".
    expect(view.getUint32(14, true)).toBe(0x3610a686);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  });
});
