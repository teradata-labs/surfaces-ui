import type { DeckDocument, LayoutNote } from "@surfaces-ui/document";

/*
 * What only a drawn slide can say: whether its words fit. An item on a canvas clips at its box, and a slide drawn
 * in a fixed layout by `DeckView` clips at its edge. Both are measured on the slides as they are drawn (the editor's
 * list draws every one whole), so the answer is about the slide a person sees, not an estimate of it.
 */

/** Rounding and a border's width are not words cut off. */
const SLACK = 2;

/** A break after one of these is where a word may be broken: "year-on-year", "and/or". */
const BREAKS = /[-\u2010-\u2014/\u00AD\u200B]/;

/**
 * The first word or number under `element` that is drawn on more than one line: "$7,277,70" over "5". `undefined`
 * where there is none, and where the page cannot say where its words are drawn.
 */
function splitWord(element: HTMLElement): string | undefined {
  const owner = element.ownerDocument;
  const range = owner.createRange();
  if (typeof range.getClientRects !== "function") return undefined;
  const walker = owner.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
      const word = match[0];
      if (word.length < 2 || BREAKS.test(word)) continue;
      range.setStart(node, match.index);
      range.setEnd(node, match.index + word.length);
      const lines = new Set<number>();
      for (const rect of Array.from(range.getClientRects())) if (rect.width > 0 && rect.height > 0) lines.add(Math.round(rect.top));
      if (lines.size > 1) return word;
    }
  }
  return undefined;
}

/** An item this much of the slide's height or more is looked at for room it leaves empty; a smaller one is a line of words in a loose box. */
const ROOMY = 0.2;
/** Words that take less than this share of their item's height leave the item looking empty. */
const SPARSE = 0.5;

/**
 * The share of an item's height its words take, top of the first to bottom of the last. `undefined` for an item
 * with no words, one that draws something else (a chart, a picture), and where the page cannot say where its words are.
 */
function wordsShare(item: HTMLElement): number | undefined {
  if (item.querySelector("canvas, svg, img, video")) return undefined;
  const owner = item.ownerDocument;
  const range = owner.createRange();
  if (typeof range.getClientRects !== "function") return undefined;
  const box = item.getBoundingClientRect();
  if (box.height <= 0) return undefined;
  let top = Infinity;
  let bottom = -Infinity;
  const walker = owner.createTreeWalker(item, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node.textContent ?? "").trim()) continue;
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      top = Math.min(top, rect.top);
      bottom = Math.max(bottom, rect.bottom);
    }
  }
  return bottom > top ? (bottom - top) / box.height : undefined;
}

/** The words of a fixed slide, each with what to call it and the field it is. */
const FIXED_WORDS: readonly [selector: string, what: string, item: string][] = [
  [".sf-deck-section", "the section label", "section"],
  [".sf-deck-title", "the title", "title"],
  [".sf-deck-text", "the text", "text"],
];

/**
 * What the slides drawn under `root` show is cut off, by slide: words of a fixed slide that run past the slide or
 * into its foot, and an item of a free slide that holds more than its box shows. Each slide is read once, from the
 * first drawing of it that has a size. `undefined` when no slide under `root` is drawn with a size (nothing is laid
 * out yet, or the list of slides is not on screen), which is not the same as nothing being wrong.
 */
export function measureDeckLayout(root: ParentNode, deck: Pick<DeckDocument, "slides">): LayoutNote[] | undefined {
  const notes: LayoutNote[] = [];
  let measured = false;
  const seen = new Set<string>();
  for (const drawn of Array.from(root.querySelectorAll<HTMLElement>(".sf-deck-slide[data-slide]"))) {
    const id = drawn.dataset.slide!;
    const index = deck.slides.findIndex((slide) => slide.id === id);
    if (index < 0 || seen.has(id)) continue;
    const box = drawn.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    seen.add(id);
    measured = true;
    const slide = deck.slides[index]!;
    const number = index + 1;
    const say = (message: string, item: string, kind: LayoutNote["kind"] = "cut-off") => notes.push({ kind, part: id, number, item, message: `Slide ${number} ("${slide.title}"): ${message}` });
    // An editor draws a slide in a fixed layout as the canvas made of it (`slideCanvas`), so what is drawn says which
    // check applies, not the slide's own layout. On such a slide an item is one of the slide's fields, and the
    // layout sizes it, so the answer is fewer words and never a larger box.
    const fixed = slide.layout !== "free";
    // One note for a fixed slide however many of its fields are cut off: they are put right together.
    const short: [what: string, field: string][] = [];
    for (const item of Array.from(drawn.querySelectorAll<HTMLElement>(".sf-canvas-item[data-item]"))) {
      const down = item.scrollHeight - item.clientHeight;
      const across = item.scrollWidth - item.clientWidth;
      const name = item.dataset.item!;
      const point = /^point-(\d+)$/.exec(name);
      const [what, field] = point ? [`point ${point[1]}`, `points/${Number(point[1]) - 1}`] : name === "words" ? ["the text", "text"] : name === "title" ? ["the title", "title"] : name === "section" ? ["the section label", "section"] : [`"${name}"`, name];
      // A word in two pieces fits its box and still reads wrong, so it is looked for whether or not anything is cut off.
      const split = splitWord(item);
      if (split) {
        const shown = split.length > 40 ? `${split.slice(0, 37)}…` : split;
        if (fixed) say(`${what} breaks "${shown}" across two lines, because this layout gives it less room than that takes. Write it shorter.`, field, "split-word");
        else say(`"${name}" breaks "${shown}" across two lines, because its box is narrower than that. Give it a larger "w", a smaller "scale", or a shorter form of it.`, name, "split-word");
      }
      // Figures or a table small at the top of a tall box read as a slide left half empty. Drawn larger they fill it.
      // The scale offered is on the low side: padding grows with it, and too much trades this note for a cut-off one.
      if (!fixed && down <= SLACK && across <= SLACK && item.getBoundingClientRect().height >= ROOMY * box.height) {
        const share = wordsShare(item);
        const placed = slide.layout === "free" ? slide.canvas.items.find((each) => each.id === name) : undefined;
        if (share !== undefined && share < SPARSE && placed) {
          const scale = Math.min(8, Math.round((placed.scale ?? 1) * Math.min(2, 0.55 / share) * 10) / 10);
          const h = Math.max(24, Math.round((placed.h * share * 1.3) / 4) * 4);
          say(`"${name}" fills ${Math.round(share * 100)}% of its height, so the slide looks half empty there. Draw it larger with "scale": ${scale}, or give it a smaller "h" (about ${h}) and use the room.`, name, "unfilled");
        }
      }
      if (down <= SLACK && across <= SLACK) continue;
      if (fixed) {
        short.push([what, field]);
        continue;
      }
      const by = [down > SLACK ? `${Math.round(down)} taller` : "", across > SLACK ? `${Math.round(across)} wider` : ""].filter(Boolean).join(" and ");
      say(`"${name}" holds more than its box shows (${by} than the box), so the end of it is cut off. Give it a larger "h" or "w", a smaller "scale", or fewer words.`, name);
    }
    if (short.length > 0) {
      const names = short.map(([what]) => what);
      const all = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
      notes.push({
        kind: "cut-off",
        part: id,
        number,
        ...(short.length === 1 ? { item: short[0]![1] } : {}),
        message: `Slide ${number} ("${slide.title}"): ${all} ${short.length > 1 ? "do" : "does"} not fit the room this layout gives ${short.length > 1 ? "them" : "it"}, so the end is cut off. Shorten the words on this slide, or move some to another slide.`,
      });
    }
    if (!fixed) continue;
    // The foot is drawn over the slide and moves nothing, so words that reach it lie under it.
    const foot = drawn.querySelector<HTMLElement>(".sf-deck-foot")?.getBoundingClientRect();
    const floor = foot && foot.height > 0 ? Math.min(foot.top, box.bottom) : box.bottom;
    const check = (element: HTMLElement, what: string, item: string) => {
      const at = element.getBoundingClientRect();
      if (at.height <= 0) return;
      if (at.bottom > box.bottom + SLACK || at.right > box.right + SLACK) say(`${what} runs past the edge of the slide and is cut off. Shorten the words on this slide, or move some to another slide.`, item);
      else if (at.bottom > floor + SLACK) say(`${what} runs into the line at the foot of the slide. Shorten the words on this slide, or move some to another slide.`, item);
    };
    for (const [selector, what, item] of FIXED_WORDS) {
      const element = drawn.querySelector<HTMLElement>(selector);
      if (element) check(element, what, item);
    }
    Array.from(drawn.querySelectorAll<HTMLElement>(".sf-deck-points > li")).forEach((point, at) => check(point, `point ${at + 1}`, `points/${at}`));
  }
  return measured ? notes : undefined;
}
