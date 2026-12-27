import type { DeckDocument, LayoutNote } from "@surfaces-ui/document";

/*
 * What only a drawn slide can say: whether its words fit. An item on a canvas clips at its box, and a slide drawn
 * in a fixed layout by `DeckView` clips at its edge. Both are measured on the slides as they are drawn (the editor's
 * list draws every one whole), so the answer is about the slide a person sees, not an estimate of it.
 */

/** Rounding and a border's width are not words cut off. */
const SLACK = 2;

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
    const say = (message: string, item: string) => notes.push({ kind: "cut-off", part: id, number, item, message: `Slide ${number} ("${slide.title}"): ${message}` });
    // An editor draws a slide in a fixed layout as the canvas made of it (`slideCanvas`), so what is drawn says which
    // check applies, not the slide's own layout. On such a slide an item is one of the slide's fields, and the
    // layout sizes it, so the answer is fewer words and never a larger box.
    const fixed = slide.layout !== "free";
    // One note for a fixed slide however many of its fields are cut off: they are put right together.
    const short: [what: string, field: string][] = [];
    for (const item of Array.from(drawn.querySelectorAll<HTMLElement>(".sf-canvas-item[data-item]"))) {
      const down = item.scrollHeight - item.clientHeight;
      const across = item.scrollWidth - item.clientWidth;
      if (down <= SLACK && across <= SLACK) continue;
      const name = item.dataset.item!;
      if (fixed) {
        const point = /^point-(\d+)$/.exec(name);
        const [what, field] = point ? [`point ${point[1]}`, `points/${Number(point[1]) - 1}`] : name === "words" ? ["the text", "text"] : name === "title" ? ["the title", "title"] : name === "section" ? ["the section label", "section"] : [`"${name}"`, name];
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
