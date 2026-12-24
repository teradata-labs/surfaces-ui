import { describe, expect, it } from "vitest";
import { type ColumnNeed, MIN_HUG, SHORT_GIVE, SHRINK_FLOOR, SMALL_OVERFLOW, STRETCH_FROM, allocateWidths, columnPage, columnsBeyond, cutsText, keysInView, likelyCut, moreToSide, textWidth, visualLength } from "./widths.js";

describe("column widths", () => {
  it("says when text probably does not fit", () => {
    expect(likelyCut(10, 200)).toBe(false);
    expect(likelyCut(40, 200)).toBe(true);
  });

  it("says which edges have more columns beyond them", () => {
    expect(moreToSide(0, 500, 500)).toEqual({ start: false, end: false });
    expect(moreToSide(0, 0, 900)).toEqual({ start: false, end: false });
    expect(moreToSide(0, 500, 900)).toEqual({ start: false, end: true });
    expect(moreToSide(200, 500, 900)).toEqual({ start: true, end: true });
    expect(moreToSide(400, 500, 900)).toEqual({ start: true, end: false });
  });
});

describe("visualLength", () => {
  it("counts capitals wider than lower case, so a column of codes is given room", () => {
    expect(visualLength("Bronze")).toBe(7);
    expect(visualLength("BRONZE")).toBe(8);
    expect(visualLength("2026-04-01")).toBe(10);
    expect(textWidth(visualLength("BRONZE"))).toBeGreaterThan(textWidth(6));
  });
});


const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const hug = (head: number, body: number, more: Partial<ColumnNeed> = {}): ColumnNeed => ({ kind: "hug", head, body, ...more });
const text = (head: number, body: number, more: Partial<ColumnNeed> = {}): ColumnNeed => ({ kind: "text", head, body, ...more });

describe("allocateWidths", () => {
  it("gives a number, date, flag or badge its heading or its widest value, whichever is wider, and no more", () => {
    const { widths } = allocateWidths([hug(100, 60), hug(60, 110), hug(30, 20)], 0);
    expect(widths).toEqual([100, 110, MIN_HUG]);
  });

  it("never gives a number spare room: text takes it, or with no text the first column", () => {
    const { widths, scrolls } = allocateWidths([text(80, 200), hug(100, 60), hug(90, 70)], 1200);
    expect(scrolls).toBe(false);
    expect(widths.slice(1)).toEqual([100, 90]);
    expect(sum(widths)).toBe(1200);
    expect(allocateWidths([hug(100, 60), hug(90, 70)], 1200).widths).toEqual([1200 - 90, 90]);
  });

  it("gives prose the spare room in proportion to its need, and leaves a short code column at its need", () => {
    const { widths } = allocateWidths([text(60, 70), text(80, 200), text(80, 300), hug(70, 50)], 1000);
    expect(widths[0]).toBe(70);
    expect(widths[3]).toBe(70);
    expect(sum(widths)).toBe(1000);
    expect(widths[2]! - 300).toBeGreaterThan(widths[1]! - 200);
  });

  it("with only codes, they share the room in proportion and numbers stay snug", () => {
    const { widths } = allocateWidths([text(60, 100), text(60, 200), hug(70, 70)], 1000);
    expect(widths[2]).toBe(70);
    expect(sum(widths)).toBe(1000);
    expect(widths[1]).toBeGreaterThan(widths[0]!);
  });

  it("cuts a text column only when the table cannot fit, in proportion to how far each is above its floor, and never a number", () => {
    const cols = [text(60, 320), text(60, 200), hug(100, 90), hug(80, 70)];
    const whole = allocateWidths(cols, 0).widths;
    const { widths, scrolls } = allocateWidths(cols, sum(whole) - 100);
    expect(scrolls).toBe(false);
    expect(sum(widths)).toBe(sum(whole) - 100);
    expect(widths[2]).toBe(whole[2]);
    expect(widths[3]).toBe(whole[3]);
    expect(whole[0]! - widths[0]!).toBeGreaterThan(whole[1]! - widths[1]!);
    expect(widths[0]).toBeGreaterThanOrEqual(SHRINK_FLOOR);
    expect(widths[1]).toBeGreaterThanOrEqual(SHRINK_FLOOR);
  });

  it("never cuts a short code (an id, a region): prose gives way, or the table scrolls", () => {
    const cols = [text(60, 130), text(60, 130), text(60, 400)];
    const whole = allocateWidths(cols, 0).widths;
    const { widths, scrolls } = allocateWidths(cols, sum(whole) - 150);
    expect(scrolls).toBe(false);
    expect(widths.slice(0, 2)).toEqual(whole.slice(0, 2));
    expect(allocateWidths(cols, sum(whole) - 400).scrolls).toBe(true);
  });

  it("lets short text give a little before a table only a little too wide scrolls, and never more than an eighth", () => {
    // A name column of 140 (heading 70, so it is a short code) beside numbers: 14px over on a grid of 510 is under 3%.
    const cols = [text(70, 140), hug(100, 90), hug(100, 90), hug(100, 90), hug(100, 90)];
    const whole = allocateWidths(cols, 0).widths;
    expect(whole[0]).toBeLessThan(STRETCH_FROM);
    const room = sum(whole) - 14;
    const { widths, scrolls } = allocateWidths(cols, room);
    expect(scrolls).toBe(false);
    expect(sum(widths)).toBe(room);
    expect(widths.slice(1)).toEqual(whole.slice(1));
    expect(widths[0]).toBe(whole[0]! - 14);
    expect(widths[0]).toBeGreaterThanOrEqual(Math.ceil(whole[0]! * (1 - SHORT_GIVE)));
    expect(widths[0]).toBeGreaterThanOrEqual(SHRINK_FLOOR);
    // A cut deeper than an eighth of the name (or under its floor) is not made: the grid scrolls and nothing is cut.
    const deeper = allocateWidths(cols, sum(whole) - 24);
    expect(deeper.scrolls).toBe(true);
    expect(deeper.widths).toEqual(whole);
  });

  it("never cuts an identifier to avoid a scroll, and keeps a wrapping column as wide as its one-word heading", () => {
    // The same small overflow that the name above gives way to: an identifier keeps its width and the grid scrolls.
    const cols = [text(70, 140, { code: true }), hug(100, 90), hug(100, 90), hug(100, 90), hug(100, 90)];
    const whole = allocateWidths(cols, 0).widths;
    const squeezed = allocateWidths(cols, sum(whole) - 14);
    expect(squeezed.scrolls).toBe(true);
    expect(squeezed.widths).toEqual(whole);
    // A description that wraps may be narrower than its values, but not than its own heading word.
    const prose = [text(115, 300, { wrap: true, word: 92, headWord: 115 }), text(90, 260), hug(100, 90)];
    const wholeProse = allocateWidths(prose, 0).widths;
    const { widths } = allocateWidths(prose, sum(wholeProse) - 400);
    expect(widths[0]).toBeGreaterThanOrEqual(115);
  });

  it("scrolls as before when short text cannot make up the overflow, or the overflow is not small", () => {
    // The members list on a grid 66px short (8% of its room): more than the share allows, and the name may give 15px at most.
    const members = [text(72, 127), hug(94, 94), hug(128, 128), hug(133, 133), hug(97, 97), hug(115, 115), hug(114, 114), hug(77, 77)];
    const whole = allocateWidths(members, 0).widths;
    const short = allocateWidths(members, sum(whole) - 66);
    expect(short.scrolls).toBe(true);
    expect(short.widths).toEqual(whole);
    // Three short columns 15% over: more than the share allows, whatever they could give.
    const codes = [text(70, 120), text(70, 120), text(70, 120)];
    const full = allocateWidths(codes, 0).widths;
    expect(allocateWidths(codes, Math.floor(sum(full) / (1 + SMALL_OVERFLOW + 0.05))).scrolls).toBe(true);
  });

  it("takes from the prose first, and from short text only the rest", () => {
    const cols = [text(70, 140), text(70, 300), hug(100, 90), hug(100, 90)];
    const whole = allocateWidths(cols, 0).widths;
    const prose = whole[1]! - Math.max(70, SHRINK_FLOOR);
    const room = sum(whole) - (prose + 10);
    const { widths, scrolls } = allocateWidths(cols, room);
    expect(scrolls).toBe(false);
    expect(widths[1]).toBe(Math.max(70, SHRINK_FLOOR));
    expect(widths[0]).toBe(whole[0]! - 10);
    expect(sum(widths)).toBe(room);
  });

  it("never takes a text column under its own heading when that is wider than the least", () => {
    const { widths } = allocateWidths([text(220, 320), text(60, 320)], 450);
    expect(widths[0]).toBeGreaterThanOrEqual(220);
    expect(sum(widths)).toBe(450);
  });

  it("scrolls with every column at its need when even the floors do not fit, and does not crush them", () => {
    const cols = [text(60, 320), text(60, 250), hug(100, 90), hug(120, 80)];
    const whole = allocateWidths(cols, 0).widths;
    const result = allocateWidths(cols, 300);
    expect(result.scrolls).toBe(true);
    expect(result.widths).toEqual(whole);
  });

  it("keeps a width somebody set, a pinned column and a number when it shrinks the rest", () => {
    const cols = [text(60, 300, { fixed: 280 }), text(60, 300, { locked: true }), text(60, 300), hug(100, 90)];
    const whole = allocateWidths(cols, 0).widths;
    const { widths } = allocateWidths(cols, sum(whole) - 120);
    expect(widths[0]).toBe(280);
    expect(widths[1]).toBe(whole[1]);
    expect(widths[3]).toBe(whole[3]);
    expect(sum(widths)).toBe(sum(whole) - 120);
    // A fixed width takes no spare room either.
    expect(allocateWidths([text(60, 300, { fixed: 280 }), text(60, 300)], 1200).widths[0]).toBe(280);
  });

  it("gives a wrapping column about half the width its longest value needs (and half a word more), and not less than its longest word", () => {
    const one = allocateWidths([text(60, 424)], 0).widths[0]!;
    const wrapped = allocateWidths([text(60, 424, { wrap: true, word: 80 })], 0).widths[0]!;
    expect(wrapped).toBe(Math.ceil((424 - 24) / 2 + (80 - 24) / 2) + 24);
    expect(wrapped).toBeLessThan(one);
    expect(allocateWidths([text(60, 300, { wrap: true, word: 290 })], 0).widths[0]).toBeGreaterThanOrEqual(290);
    // At its floor it can still shrink to the longest word.
    expect(allocateWidths([text(60, 424, { wrap: true, word: 150 }), hug(100, 100)], 330).widths).toEqual([230, 100]);
  });

  it("fits the members list of the benchmark (905px wide) with its last column whole, once headings and values are measured and not guessed at 8px a character", () => {
    // Measured in Chromium: Member (text), Tier (badge), Points balance, Lifetime earned, Multiplier, Enrolled, Last activity, ID.
    const measured = [text(78, 135), hug(81, 94), hug(128, 70), hug(133, 70), hug(97, 60), hug(87, 115), hug(114, 114), hug(77, 77)];
    const { widths, scrolls } = allocateWidths(measured, 905);
    expect(scrolls).toBe(false);
    expect(sum(widths)).toBe(905);
    expect(widths.slice(1)).toEqual(allocateWidths(measured, 0).widths.slice(1));
    // The same columns sized by characters, as before, wanted 1064px and the grid scrolled with "Last activity" half drawn.
    const guessed = [text(56, 152), hug(80, 104), hug(160, 100), hug(168, 100), hug(128, 80), hug(112, 120), hug(152, 120), hug(64, 80)];
    expect(allocateWidths(guessed, 905).scrolls).toBe(true);
  });

  it("fills exactly, with no column under its floor, for many widths and mixes of columns", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 400; round++) {
      const count = 2 + Math.floor(random() * 12);
      const cols: ColumnNeed[] = Array.from({ length: count }, (_, i) => {
        const head = 40 + Math.floor(random() * 120);
        const body = Math.floor(random() * 420);
        const more: Partial<ColumnNeed> = random() < 0.15 ? { fixed: 60 + Math.floor(random() * 200) } : random() < 0.15 ? { wrap: true, word: 60 + Math.floor(random() * 100) } : {};
        return i === 0 || random() < 0.5 ? text(head, body, more) : hug(head, body, more);
      });
      const available = 200 + Math.floor(random() * 1800);
      const whole = allocateWidths(cols, 0).widths;
      const { widths, scrolls } = allocateWidths(cols, available);
      if (scrolls) {
        expect(widths).toEqual(whole);
        expect(sum(whole)).toBeGreaterThan(available);
        continue;
      }
      expect(sum(widths)).toBeLessThanOrEqual(available);
      // Shrunk to the room, or filled to the pixel (unless every column is fixed): never a blank end, never past the room.
      if (cols.some((c) => c.fixed === undefined)) expect(sum(widths)).toBe(available);
      cols.forEach((c, i) => {
        if (c.fixed !== undefined) expect(widths[i]).toBe(c.fixed);
        else if (c.kind === "hug") expect(widths[i]).toBeGreaterThanOrEqual(whole[i]!);
        else expect(widths[i]).toBeGreaterThanOrEqual(!c.wrap && whole[i]! < STRETCH_FROM ? Math.min(whole[i]!, Math.max(c.head, SHRINK_FLOOR, Math.ceil(whole[i]! * (1 - SHORT_GIVE)))) : Math.min(whole[i]!, c.wrap ? Math.max(c.word ?? 0, SHRINK_FLOOR) : Math.max(c.head, SHRINK_FLOOR)));
      });
    }
  });
});

describe("columnsBeyond", () => {
  // Six columns of 100 in a view of 250: the table is 600 wide.
  const widths = [100, 100, 100, 100, 100, 100];

  it("counts the columns cut at or past the end, and none when the table fits or has no width yet", () => {
    expect(columnsBeyond(widths, 0, 250)).toEqual({ start: 0, end: 4 });
    expect(columnsBeyond(widths, 0, 600)).toEqual({ start: 0, end: 0 });
    expect(columnsBeyond(widths, 0, 0)).toEqual({ start: 0, end: 0 });
    expect(columnsBeyond(widths, 0, 300)).toEqual({ start: 0, end: 3 });
  });

  it("counts a column cut by the edge, and one scrolled partly out of view at the start", () => {
    // 150 in: the first column has gone and the second is half out; the fifth is cut at the end.
    expect(columnsBeyond(widths, 150, 250)).toEqual({ start: 2, end: 2 });
    expect(columnsBeyond(widths, 350, 250)).toEqual({ start: 4, end: 0 });
  });

  it("leaves pinned columns out: they are always in view, and what scrolls under them has gone from the start", () => {
    expect(columnsBeyond(widths, 0, 250, 1)).toEqual({ start: 0, end: 4 });
    expect(columnsBeyond(widths, 100, 250, 1)).toEqual({ start: 1, end: 3 });
    expect(columnsBeyond(widths, 200, 250, 1)).toEqual({ start: 2, end: 2 });
  });
});

describe("columnPage", () => {
  const widths = [100, 100, 100, 100, 100, 100];

  it("scrolls toward the end so the first column that was cut or out of view starts at the edge", () => {
    expect(columnPage("end", widths, 0, 250)).toBe(200);
    expect(columnPage("end", widths, 0, 250, 1)).toBe(100);
    // Never past the end of the scroll.
    expect(columnPage("end", widths, 200, 250)).toBe(350);
    expect(columnPage("end", widths, 350, 250)).toBe(350);
  });

  it("scrolls toward the start by the columns that fit before the first one fully in view", () => {
    expect(columnPage("start", widths, 350, 250)).toBe(200);
    expect(columnPage("start", widths, 100, 250)).toBe(0);
    expect(columnPage("start", widths, 250, 250, 1)).toBe(200);
    expect(columnPage("start", widths, 0, 250)).toBe(0);
  });

  it("moves along by a page of pixels when one column is wider than the room, rather than not at all", () => {
    expect(columnPage("end", [400, 400, 400], 0, 300)).toBe(300);
    expect(columnPage("start", [400, 400, 400], 800, 300)).toBe(400);
  });
});

describe("keeping the key columns in view", () => {
  // Ranks: 0 the first column, pinned and sorted; 1 a status column; 2 the rest, in the author's order; 3 long free text and wide identifiers.
  it("leaves the order alone when every ranked column is already in view", () => {
    expect(keysInView([100, 200, 100, 300], [0, 2, 2, 2], 450)).toEqual([0, 1, 2, 3]);
  });

  it("leaves the order alone when nothing is known of the width", () => {
    expect(keysInView([100, 200, 100, 300], [0, 2, 2, 1], 0)).toEqual([0, 1, 2, 3]);
  });

  it("brings a status column that would be cut forward, and fills the rest in the author's order, numbers included", () => {
    // name, two long texts, a number, another number, a status: 650 wide in a view of 450.
    expect(keysInView([100, 150, 150, 80, 80, 90], [0, 2, 2, 2, 2, 1], 450)).toEqual([0, 1, 3, 5, 2, 4]);
  });

  it("lets a narrower column after a wide one in, so as many columns fit as can", () => {
    expect(keysInView([100, 150, 150, 80, 80, 90], [0, 2, 2, 2, 2, 1], 450).slice(0, 4)).toEqual([0, 1, 3, 5]);
  });

  it("sends long free text and wide identifiers behind the scroll before a number or a date, whatever order the author wrote", () => {
    // name, description, supplier, status, days late, promised, revised: 780 wide in a view of 500.
    expect(keysInView([120, 200, 180, 100, 70, 100, 100], [0, 3, 3, 1, 2, 2, 2], 500)).toEqual([0, 3, 4, 5, 6, 1, 2]);
  });

  it("does not move a number ahead of the author's text columns", () => {
    expect(keysInView([100, 100, 100, 100, 100, 100], [0, 2, 2, 2, 2, 1], 300)).toEqual([0, 1, 5, 2, 3, 4]);
  });

  it("keeps a sorted column in view before a status column, when both cannot be", () => {
    const order = keysInView([100, 200, 200, 150], [0, 2, 1, 0], 300);
    expect(order.slice(0, 2)).toEqual([0, 3]);
    expect(order.indexOf(2)).toBeGreaterThan(1);
  });

  it("keeps the order of the columns it keeps and of those it moves", () => {
    expect(keysInView([100, 100, 100, 100, 100, 100], [0, 2, 2, 2, 1, 1], 300)).toEqual([0, 4, 5, 1, 2, 3]);
  });
});

describe("identifiers and cut text", () => {
  it("never cuts an identifier, however long: prose gives way instead", () => {
    // A part number needs 190 (over STRETCH_FROM), a description 300; 400 for both and a number of 60.
    const columns = [text(70, 190, { code: true }), text(90, 300), hug(60, 60)];
    const { widths, scrolls } = allocateWidths(columns, 420);
    expect(scrolls).toBe(false);
    expect(widths[0]).toBe(190);
    expect(widths[1]).toBe(170);
  });

  it("does not hand spare room to an identifier while there is prose", () => {
    const { widths } = allocateWidths([text(70, 190, { code: true }), text(90, 200)], 600);
    expect(widths[0]).toBe(190);
    expect(widths[1]).toBe(410);
  });

  it("says when text is cut or the table scrolls, and not when it all fits", () => {
    const fits = [text(70, 100), text(70, 100)];
    expect(cutsText(fits, allocateWidths(fits, 500))).toBe(false);
    const prose = [text(70, 300), text(70, 300)];
    expect(cutsText(prose, allocateWidths(prose, 450))).toBe(true);
    const codes = [text(70, 200, { code: true }), text(70, 200, { code: true })];
    expect(cutsText(codes, allocateWidths(codes, 300))).toBe(true);
    // A long value that is capped at the widest a column is drawn is not cut by the room.
    const long = [text(70, 900)];
    expect(cutsText(long, allocateWidths(long, 400))).toBe(false);
    // Text that wraps is not cut: it takes a second line.
    const wrapping = [text(70, 300, { wrap: true, word: 80 }), text(70, 300, { wrap: true, word: 80 })];
    expect(cutsText(wrapping, allocateWidths(wrapping, 450))).toBe(false);
  });
});
