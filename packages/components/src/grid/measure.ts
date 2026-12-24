import { CELL_PADDING } from "./widths.js";

/** What one column holds, as text to measure. */
export interface ProbeColumn {
  name: string;
  /** The heading as drawn. */
  head: string;
  /** The values to measure: the first rows' and the longest of the first block. */
  values: string[];
  /** For badges: the tone and colour slot each value is drawn with (they set the badge's frame). */
  tones?: Record<string, { tone?: string; slot?: number | string }>;
  /** Whether the values are drawn as badges. */
  badge: boolean;
  /** Whether a rule's mark sits in the column's cells. */
  marked: boolean;
  /** The longest word, for a column that may wrap. */
  word?: string;
  /** Whether the row's open arrow stands at the end of this column's cells, which take room for it. */
  arrow?: boolean;
  /** Whether its values are set in the medium weight (the first column of rows that open something), which is wider. */
  strong?: boolean;
}

/** Widths measured in the grid's own fonts and tokens, in px. A cell's width includes its padding. */
export interface Measured {
  head: Record<string, number>;
  /** The heading's own text, without its sort arrow and handle. */
  name: Record<string, number>;
  /** How much of its width text keeps at the compact size (one step down), between 0 and 1. */
  small: number;
  body: Record<string, number>;
  word: Record<string, number>;
  /** The padding of a cell on both sides. */
  padding: number;
  /** One line of text: a wrapping row is its row height plus this. */
  lineHeight: number;
}

/** An element's width in whole px, rounded up: a fraction short of the room cuts the text with an ellipsis. */
const wide = (element: Element) => Math.ceil(element.getBoundingClientRect().width);

/**
 * Measures headings and values by drawing them, the way the grid will, out of sight and for an instant, inside `host`
 * (its scroll area, so they take its fonts and tokens). Exact where an estimate from character counts is not: the
 * font, its size, tabular figures and the badge's frame are all in. Returns null when nothing has a width (a hidden
 * container, or a test without layout), and the grid estimates instead. `ordered`: more than one sort, so each arrow carries its place ("↓2").
 */
export function measureColumns(host: HTMLElement, columns: ProbeColumn[], ordered = false): Measured | null {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:absolute;top:0;display:flex;flex-direction:column;align-items:flex-start;visibility:hidden;pointer-events:none";
  const esc = (text: string) => text.replace(/[&<]/g, (c) => (c === "&" ? "&amp;" : "&lt;"));
  const style = 'style="position:static;width:max-content;height:auto"';
  const cell = (text: string, marked: boolean, badge?: { tone?: string; slot?: number | string }, strong?: boolean, arrow?: boolean) =>
    `<div class="sf-grid-cell" data-probe style="position:static;width:max-content;height:auto${strong ? ";font-weight:var(--sf-font-weight-medium)" : ""}${arrow ? ";padding-inline-end:var(--sf-space-6)" : ""}"${marked ? " data-marked" : ""}>${badge ? `<span class="sf-status sf-grid-badge"${badge.tone ? ` data-tone="${badge.tone}"` : ""}${badge.slot ? ` data-slot="${badge.slot}"` : ""}><span class="sf-status-mark"></span>${esc(text)}</span>` : esc(text)}</div>`;
  // Everything is drawn at once and read after, so the browser lays it out once.
  box.innerHTML =
    `<div style="position:static;line-height:var(--sf-line-height);font-size:var(--sf-font-size-cell)">Ag</div><div style="position:static;font-size:var(--sf-font-size-sm)">Ag</div>${cell("", false)}` +
    columns
      .map((column) => `<div class="sf-grid-head" data-probe ${style}><button class="sf-grid-sort"><span class="sf-grid-name">${esc(column.head)}</span><span class="sf-grid-arrow">↓${ordered ? "2" : ""}</span></button><span class="sf-grid-resize"></span></div>${column.values.map((value) => cell(value, column.marked, column.badge ? (column.tones?.[value] ?? {}) : undefined, column.strong, column.arrow)).join("")}${column.word ? cell(column.word, column.marked, undefined, column.strong, column.arrow) : ""}`)
      .join("");
  host.appendChild(box);
  try {
    const [line, small, empty, ...rest] = [...box.children] as HTMLElement[];
    const padding = getComputedStyle(empty!);
    const cellSize = Number.parseFloat(getComputedStyle(line!).fontSize) || 0;
    const smallSize = Number.parseFloat(getComputedStyle(small!).fontSize) || 0;
    const result: Measured = { head: {}, name: {}, small: cellSize > 0 && smallSize > 0 ? Math.min(1, smallSize / cellSize) : 1, body: {}, word: {}, padding: (Number.parseFloat(padding.paddingLeft) || 0) + (Number.parseFloat(padding.paddingRight) || 0) || CELL_PADDING, lineHeight: Math.round(line!.getBoundingClientRect().height) };
    let at = 0;
    for (const column of columns) {
      result.name[column.name] = wide(rest[at]!.querySelector(".sf-grid-name") ?? rest[at]!);
      result.head[column.name] = wide(rest[at++]!);
      result.body[column.name] = Math.max(0, ...column.values.map(() => wide(rest[at++]!)));
      if (column.word) result.word[column.name] = wide(rest[at++]!);
    }
    return columns.some((column) => result.head[column.name]) ? result : null;
  } finally {
    box.remove();
  }
}
