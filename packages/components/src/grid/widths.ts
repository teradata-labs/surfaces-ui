/** Rough width of one character in a grid cell, in px: enough to tell a value that fits from one that is cut. */
export const CHAR_WIDTH = 8;
/** Room a cell's padding takes on both sides, in px. */
export const CELL_PADDING = 24;
/** Room a header takes beside its label: the sort arrow and the resize handle, in px. */
export const HEAD_PADDING = 48;
/** The narrowest and widest a column is given by default; a person's own width is not held to these. */
export const MIN_DEFAULT = 80;
export const MAX_DEFAULT = 320;

/** How many characters of average width the text takes: a capital is about a third wider, so TIER CODES are not cut at the default width. */
export function visualLength(text: string): number {
  let capitals = 0;
  for (const char of text) if (char !== char.toLowerCase() && char === char.toUpperCase()) capitals++;
  return text.length + Math.ceil(capitals / 3);
}

/** What a badge takes beside its text, in characters: its padding, border and mark. */
export const BADGE_CHARS = 4;

/** The width the text needs, in px, as best it can be told without measuring. */
export function textWidth(characters: number, padding = CELL_PADDING): number {
  return Math.round(characters * CHAR_WIDTH + padding);
}

/** Whether text of this length is probably cut short in a cell this wide (an estimate; the full text is also in the viewer). */
export function likelyCut(characters: number, width: number, padding = CELL_PADDING): boolean {
  return textWidth(characters, padding) > width;
}

/** The narrowest a number, date, flag or badge column is drawn: its header and sort arrow aside, a one-digit column is not a sliver. */
export const MIN_HUG = 56;
/** The narrowest a text column is shrunk to, when the grid cannot fit it whole and it has no longer heading. */
export const SHRINK_FLOOR = 96;
/** A text column whose widest value needs this much (px) is prose: it takes the spare room, and gives way when the grid is narrow. Shorter ones are codes. */
export const STRETCH_FROM = 144;

/** A table this much too wide or less once the prose has given all it can (a share of the room it has) is not scrolled for it while short text can give way: a letter or two cut from a name is better than a last column half drawn. (At a tenth, and a quarter each, ids were cut to "CELL_R2…", which no longer says which cell it is.) */
export const SMALL_OVERFLOW = 0.08;
/** How much of its width a short text column gives up in that case, at most: an eighth, and never under its heading or `SHRINK_FLOOR`. */
export const SHORT_GIVE = 0.12;

/** What the grid knows about one column when it shares its width. Every width is in px and includes the cell's padding. */
export interface ColumnNeed {
  /** The whole heading: its label, the sort arrow and the resize handle. */
  head: number;
  /** The widest of the sampled values, whole with its padding (and a rule's mark, a badge's frame); 0 when none are read yet. */
  body: number;
  /** A number, date, flag or badge hugs its content; text takes what is left. */
  kind: "hug" | "text";
  /** A width a person or `columns.widths` set: kept as it is. */
  fixed?: number;
  /** A text column that may take two lines: it is given about half the width its longest value needs in one. */
  wrap?: boolean;
  /** The widest single word of a wrapping column's values, with padding: it is never given less. */
  word?: number;
  /** The heading's width on one line, when `head` is what it takes broken onto two: the heading row is a line taller while a column is narrower than this. */
  headFull?: number;
  /** The heading's width when it is one word, which a wrapping column is never given less than: a word is not broken across lines. */
  headWord?: number;
  /** Never shrunk (a pinned column); it can still take spare room. */
  locked?: boolean;
  /** An identifier (every value one word: a part number, an order code): sized to its content, never shrunk or wrapped. */
  code?: boolean;
}

export interface Allocation {
  widths: number[];
  /** True when the columns, at the least they can be given, are wider than the grid: it scrolls sideways, every column whole. */
  scrolls: boolean;
}

/** How wide a column wants to be, and the least it is shrunk to. */
function needOf(column: ColumnNeed, padding: number): { need: number; floor: number } {
  if (column.fixed !== undefined) return { need: column.fixed, floor: column.fixed };
  const wrapped = column.wrap === true && column.body > 0;
  // Two lines need half the text, and half a word more, since a line breaks between words and is rarely full.
  const body = wrapped ? Math.min(column.body, Math.max(Math.ceil((column.body - padding) / 2 + Math.max(0, (column.word ?? 0) - padding) / 2) + padding, column.word ?? 0)) : column.body;
  const wanted = Math.max(column.head, body, MIN_HUG);
  const need = Math.ceil(column.kind === "text" ? Math.min(wanted, Math.max(MAX_DEFAULT, column.head)) : wanted);
  // A short code (an id, a region name) is never cut: it is the one thing a row cannot be read without. Text that is prose is.
  if (column.kind === "hug" || column.locked || column.code || (!wrapped && need < STRETCH_FROM)) return { need, floor: need };
  return { need, floor: Math.min(need, Math.ceil(Math.max(wrapped ? Math.max(column.word ?? 0, column.headWord ?? 0) : column.head, SHRINK_FLOOR))) };
}

/** Whether any text column that is free to be sized is given less than it needs: its text is cut, by the room or by the scroll. */
export function cutsText(columns: ColumnNeed[], allocation: Allocation, padding = CELL_PADDING): boolean {
  return allocation.scrolls || columns.some((column, index) => column.kind === "text" && column.fixed === undefined && !column.wrap && allocation.widths[index]! < needOf(column, padding).need);
}

/** Gives `amount` px to the columns at `at`, in proportion to `weights`, to the pixel (the last takes the remainder). */
function give(widths: number[], at: number[], weights: number[], amount: number): void {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let given = 0;
  at.forEach((index, i) => {
    const part = i === at.length - 1 ? amount - given : Math.floor((amount * weights[i]!) / total);
    widths[index] = widths[index]! + part;
    given += part;
  });
}

/**
 * Shares a grid's width among its columns, from what each one holds.
 *
 * - A number, date, flag or badge column hugs its content: its widest sampled value or its heading, whichever is
 *   wider, with padding; it is never cut and never takes spare room.
 * - A text column is given what its content needs (up to `MAX_DEFAULT`); a wrapping one about half of it and half a word
 *   more, never less than its longest word. A width a person or `columns.widths` set is kept.
 * - When everything fits, the spare room goes to the text columns that are prose (`STRETCH_FROM` and up, or wrapping),
 *   in proportion to their need; with none, to every text column in proportion; with no text column, to the first column,
 *   the one that names the row. So no table ends in blank space (unless every column is fixed), and numbers stay snug.
 * - When they do not fit, the prose columns shrink in proportion to how far each is above its floor (its heading, and at
 *   least `SHRINK_FLOOR`; a wrapping column's longest word or one-word heading), to the pixel; numbers and short codes (a text column that
 *   needs less than `STRETCH_FROM`) stay whole. If even the floors do not fit, nothing is shrunk: every column keeps its need and the grid scrolls sideways (`scrolls`), so what is on
 *   screen is readable, and the scroll cue marks the edge. One exception, for a table only a little too wide (what the prose
 *   cannot give up is `SMALL_OVERFLOW` of the room or less): once the prose has given all it can, short text columns (not identifiers) give up
 *   the rest, at most `SHORT_GIVE` of their width and never under their heading or `SHRINK_FLOOR`, if that is enough
 *   to avoid the scroll; otherwise nothing is cut and the grid scrolls.
 *
 * `available` 0 means the grid's width is not known: the needs come back and nothing scrolls.
 */
export function allocateWidths(columns: ColumnNeed[], available: number, padding = CELL_PADDING): Allocation {
  const sized = columns.map((column) => needOf(column, padding));
  const widths = sized.map((size) => size.need);
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (available <= 0 || columns.length === 0) return { widths, scrolls: false };
  const space = Math.floor(available) - total;
  if (space < 0) {
    const deficit = -space;
    const slack = sized.map((size, index) => (columns[index]!.kind === "text" && columns[index]!.fixed === undefined ? size.need - size.floor : 0));
    const room = slack.reduce((sum, value) => sum + value, 0);
    // What short text could give, when the table is only a little too wide and the prose cannot make up the rest.
    const short = columns.map((column, index) => (room < deficit && deficit - room <= available * SMALL_OVERFLOW && column.kind === "text" && column.fixed === undefined && !column.locked && !column.code && slack[index] === 0 ? Math.max(0, widths[index]! - Math.max(column.head, SHRINK_FLOOR, Math.ceil(widths[index]! * (1 - SHORT_GIVE)))) : 0));
    const spare = short.reduce((sum, value) => sum + value, 0);
    if (room + spare < deficit) return { widths, scrolls: true };
    const next = [...widths];
    // The prose gives all it can, and short text only the rest.
    const parts = (values: number[], total: number) => {
      const sum = values.reduce((a, b) => a + b, 0);
      let taken = 0;
      const out = values.map((value) => {
        const part = sum === 0 ? 0 : Math.floor((total * value) / sum);
        taken += part;
        return part;
      });
      // The pixels left over, one each from the columns that still have room.
      for (let rest = total - taken, index = 0; rest > 0 && sum > 0; index = (index + 1) % out.length) {
        if (out[index]! < values[index]!) {
          out[index]!++;
          rest--;
        }
      }
      return out;
    };
    const fromProse = parts(slack, Math.min(deficit, room));
    const fromShort = parts(short, deficit - Math.min(deficit, room));
    next.forEach((_, index) => (next[index] = widths[index]! - fromProse[index]! - fromShort[index]!));
    return { widths: next, scrolls: false };
  }
  const open = widths.map((_, index) => index).filter((index) => columns[index]!.fixed === undefined);
  const text = open.filter((index) => columns[index]!.kind === "text");
  const prose = text.filter((index) => columns[index]!.wrap === true || (widths[index]! >= STRETCH_FROM && !columns[index]!.code));
  // Spare room goes to prose, else to the codes, else to the first column; a number never takes any.
  const take = prose.length > 0 ? prose : text.length > 0 ? text : open.slice(0, 1);
  if (space > 0 && take.length > 0) give(widths, take, take.map((index) => sized[index]!.need), space);
  return { widths, scrolls: false };
}

/** Which edges of a grid have more columns beyond them: where a cue that it scrolls sideways goes. */
export function moreToSide(scrollLeft: number, viewWidth: number, contentWidth: number): { start: boolean; end: boolean } {
  if (viewWidth <= 0 || contentWidth <= viewWidth + 1) return { start: false, end: false };
  return { start: scrollLeft > 1, end: scrollLeft + viewWidth < contentWidth - 1 };
}

/**
 * How many columns lie wholly or partly beyond each edge of the view: those cut at, or past, the end; and, at the
 * start, those that have scrolled under the pinned columns or off to the side. Pinned columns are always in view.
 */
export function columnsBeyond(widths: readonly number[], scrollLeft: number, viewWidth: number, pinnedCount = 0): { start: number; end: number } {
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (viewWidth <= 0 || total <= viewWidth + 1) return { start: 0, end: 0 };
  const pinned = widths.slice(0, pinnedCount).reduce((sum, width) => sum + width, 0);
  let offset = 0;
  let start = 0;
  let end = 0;
  widths.forEach((width, index) => {
    if (index >= pinnedCount) {
      if (offset < scrollLeft + pinned - 1) start++;
      if (offset + width > scrollLeft + viewWidth + 1) end++;
    }
    offset += width;
  });
  return { start, end };
}

/**
 * Where a press on "more columns" scrolls to: a page of columns, so that a column starts at the pinned edge. Toward
 * the end, the first column that was cut or out of view; toward the start, the columns that fit just before the
 * first one now fully in view. Never past either end of the scroll.
 */
export function columnPage(side: "start" | "end", widths: readonly number[], scrollLeft: number, viewWidth: number, pinnedCount = 0): number {
  const starts: number[] = [];
  let total = 0;
  for (const width of widths) {
    starts.push(total);
    total += width;
  }
  const pinned = pinnedCount > 0 ? starts[pinnedCount - 1]! + widths[pinnedCount - 1]! : 0;
  const clamp = (left: number) => Math.min(Math.max(0, total - viewWidth), Math.max(0, left));
  if (side === "end") {
    const next = widths.findIndex((width, index) => index >= pinnedCount && starts[index]! + width > scrollLeft + viewWidth + 1);
    if (next < 0) return clamp(scrollLeft);
    const left = starts[next]! - pinned;
    // A column wider than the room moves along by a page of pixels instead.
    return clamp(left > scrollLeft + 1 ? left : scrollLeft + viewWidth - pinned);
  }
  const found = widths.findIndex((_, index) => index >= pinnedCount && starts[index]! >= scrollLeft + pinned - 1);
  const first = found < 0 ? widths.length : found;
  const before = (index: number) => (index >= widths.length ? total : starts[index]!);
  let from = Math.max(pinnedCount, first - 1);
  while (from - 1 >= pinnedCount && before(first) - starts[from - 1]! <= viewWidth - pinned) from--;
  return clamp(starts[from]! - pinned);
}

/**
 * The order of columns that keeps what a row is read by in view when a table has to scroll sideways: `rank` 0 is the
 * first column, pinned and sorted columns; 1 a column the page filters, colours, bars or marks with a status (badges,
 * flags, words for codes); 2 anything else that is short (a number, a date, a few words), which keeps the author's
 * order; 3 long free text and identifiers, which go behind the scroll first (they need the most room, and a number or a
 * date the reader came for is not given up to make room for them). The columns that fit in `available` px, taken by
 * rank and kept in their own order, come first, and a column that does not fit lets a narrower one after it in; the rest
 * follow in their order, behind the scroll. Returns the indexes in the new order; the same order when every column of
 * rank 0 to 2 is already in view.
 */
export function keysInView(widths: readonly number[], rank: readonly number[], available: number): number[] {
  const same = widths.map((_, index) => index);
  if (available <= 0) return same;
  let edge = 0;
  const cut = widths.some((width) => (edge += width) > available + 1);
  if (!cut) return same;
  const keep = new Set<number>();
  let used = 0;
  for (const level of [0, 1, 2, 3]) {
    for (const index of same) {
      if (rank[index] === level && used + widths[index]! <= available + 1) {
        keep.add(index);
        used += widths[index]!;
      }
    }
  }
  return [...same.filter((index) => keep.has(index)), ...same.filter((index) => !keep.has(index))];
}
