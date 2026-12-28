import { writeFileSync } from "node:fs";
import type { Browser } from "playwright";

/**
 * Design defects a browser can find with no judge and no taste: text that is cut off, text drawn over other text, a page
 * wider than its window, very small text, and chart labels that collide or run off the chart. The same pass for every
 * side, at a desktop and a phone width. Counts of text styles are measures, not defects.
 */
export const DEFECT_VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;

export interface DefectFinding {
  kind: "clipped" | "truncated" | "overlap" | "offPage" | "tiny" | "chartOverlap" | "chartCut";
  text: string;
  other?: string;
}

export interface DefectReport {
  overflowX: boolean;
  findings: DefectFinding[];
  counts: Record<DefectFinding["kind"], number>;
  look?: unknown;
  measures: { textLeaves: number; fontSizes: number; fontFamilies: number; textColors: number; canvasLabels: number };
}

/** Records where a canvas draws each string, per canvas; a full clear starts the canvas afresh. Installed before the page's own scripts. */
export const CANVAS_BOX_HOOK = () => {
  type Box = { text: string; x0: number; y0: number; x1: number; y1: number; turned: boolean; cut: boolean };
  const boxes = new Map<HTMLCanvasElement, Box[]>();
  (window as unknown as { __benchCanvasBoxes: typeof boxes }).__benchCanvasBoxes = boxes;
  const proto = CanvasRenderingContext2D.prototype;
  // The clip in force, as far as rectangles go (what chart libraries clip a legend or a plot with): text drawn outside it is not seen.
  type Clip = { x0: number; y0: number; x1: number; y1: number };
  const state = new WeakMap<CanvasRenderingContext2D, { clip?: Clip; stack: (Clip | undefined)[]; pending?: Clip }>();
  const of = (c: CanvasRenderingContext2D) => state.get(c) ?? (state.set(c, { stack: [] }), state.get(c)!);
  const wrap = <K extends "save" | "restore" | "beginPath" | "rect" | "clip">(name: K, before: (c: CanvasRenderingContext2D, args: number[]) => void) => {
    const original = proto[name] as (...a: unknown[]) => unknown;
    (proto as unknown as Record<string, unknown>)[name] = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      try {
        before(this, args as number[]);
      } catch {
        // Recording must never change what the page does.
      }
      return original.apply(this, args);
    };
  };
  wrap("save", (c) => of(c).stack.push(of(c).clip));
  wrap("restore", (c) => {
    const s = of(c);
    if (s.stack.length > 0) s.clip = s.stack.pop();
  });
  wrap("beginPath", (c) => (of(c).pending = undefined));
  wrap("rect", (c, [x, y, w, h]) => {
    const m = c.getTransform();
    if (Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01) return;
    const xs = [m.a * x! + m.e, m.a * (x! + w!) + m.e];
    const ys = [m.d * y! + m.f, m.d * (y! + h!) + m.f];
    of(c).pending = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });
  wrap("clip", (c) => {
    const s = of(c);
    if (!s.pending) return;
    s.clip = s.clip ? { x0: Math.max(s.clip.x0, s.pending.x0), y0: Math.max(s.clip.y0, s.pending.y0), x1: Math.min(s.clip.x1, s.pending.x1), y1: Math.min(s.clip.y1, s.pending.y1) } : s.pending;
  });
  const clear = proto.clearRect;
  proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    try {
      const m = this.getTransform();
      if (Math.abs(w * m.a) >= this.canvas.width - 2 && Math.abs(h * m.d) >= this.canvas.height - 2) boxes.set(this.canvas, []);
    } catch {
      // Recording must never change what the page does.
    }
    return clear.call(this, x, y, w, h);
  };
  const fill = proto.fillText;
  proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, max?: number) {
    try {
      const said = String(text).trim();
      const list = boxes.get(this.canvas) ?? [];
      if (!boxes.has(this.canvas)) boxes.set(this.canvas, list);
      if (said && list.length < 800 && this.globalAlpha > 0.05) {
        const measured = this.measureText(String(text));
        const size = Number.parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? "12");
        const up = measured.actualBoundingBoxAscent || size * 0.75;
        const down = measured.actualBoundingBoxDescent || size * 0.2;
        const left = measured.actualBoundingBoxLeft ?? 0;
        const right = measured.actualBoundingBoxRight || measured.width;
        const m = this.getTransform();
        const corners = [[x - left, y - up], [x + right, y - up], [x - left, y + down], [x + right, y + down]].map(([px, py]) => [m.a * px! + m.c * py! + m.e, m.b * px! + m.d * py! + m.f]);
        const xs = corners.map((c) => c[0]!);
        const ys = corners.map((c) => c[1]!);
        const box = { text: said, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), turned: Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01, cut: false };
        const clip = state.get(this)?.clip;
        const edge = { x0: Math.max(clip?.x0 ?? 0, 0), y0: Math.max(clip?.y0 ?? 0, 0), x1: Math.min(clip?.x1 ?? this.canvas.width, this.canvas.width), y1: Math.min(clip?.y1 ?? this.canvas.height, this.canvas.height) };
        const area = Math.max(1, (box.x1 - box.x0) * (box.y1 - box.y0));
        const seen = Math.max(0, Math.min(box.x1, edge.x1) - Math.max(box.x0, edge.x0)) * Math.max(0, Math.min(box.y1, edge.y1) - Math.max(box.y0, edge.y0));
        // Mostly outside what is drawn (a legend's next page): not on the chart at all. Partly outside: a label that is cut.
        if (seen / area >= 0.5) {
          box.cut = seen / area < 0.92;
          list.push(box);
        }
      }
    } catch {
      // Recording must never change what the page does.
    }
    return max === undefined ? fill.call(this, text, x, y) : fill.call(this, text, x, y, max);
  };
};

/** Runs in the page. */
export const findDefectsInPage = (): DefectReport => {
  type Kind = DefectReport["findings"][number]["kind"];
  const findings: DefectReport["findings"] = [];
  const counts: Record<Kind, number> = { clipped: 0, truncated: 0, overlap: 0, offPage: 0, tiny: 0, chartOverlap: 0, chartCut: 0 };
  const add = (kind: Kind, text: string, other?: string) => {
    counts[kind] += 1;
    if (findings.filter((f) => f.kind === kind).length < 12) findings.push({ kind, text: text.slice(0, 70), ...(other ? { other: other.slice(0, 70) } : {}) });
  };
  const view = document.documentElement.clientWidth;
  const overflowX = document.documentElement.scrollWidth > view + 2;

  // Every element that holds text of its own and is drawn.
  type Leaf = { element: Element; text: string; box: DOMRect; style: CSSStyleDeclaration };
  const leaves: Leaf[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  for (let node = walker.nextNode(); node && leaves.length < 4000; node = walker.nextNode()) {
    const said = (node.textContent ?? "").replace(/\s+/g, " ").trim();
    const element = node.parentElement;
    if (!said || !element || seen.has(element)) continue;
    if (element.closest("script, style, noscript, template, option, [aria-hidden='true'], details:not([open]) > :not(summary)")) continue;
    if (!(element as HTMLElement).checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const range = document.createRange();
    // The text itself, not all its element holds: a cell's number beside a note kept for screen readers took the hidden note's width.
    range.selectNode(node);
    const box = range.getBoundingClientRect();
    if (box.width < 3 || box.height < 3) continue;
    const style = getComputedStyle(element);
    const own = element.getBoundingClientRect();
    // Text kept for screen readers only is drawn in a box of a pixel or two.
    if (own.width <= 2 || own.height <= 2 || style.clipPath !== "none" || (style.clip !== "auto" && style.position === "absolute")) continue;
    // The same, when it is an ancestor that is hidden from sight (a table kept for screen readers beside a chart).
    let unseen = false;
    for (let up: Element | null = element.parentElement; up && up !== document.body; up = up.parentElement) {
      const s = getComputedStyle(up);
      const frame = up.getBoundingClientRect();
      if (s.clipPath !== "none" || (s.clip !== "auto" && /absolute|fixed/.test(s.position)) || ((frame.width <= 2 || frame.height <= 2) && s.overflowX !== "visible")) {
        unseen = true;
        break;
      }
    }
    if (unseen) continue;
    seen.add(element);
    leaves.push({ element, text: said, box, style });
  }

  const scrolls = (s: CSSStyleDeclaration, axis: "x" | "y") => /auto|scroll/.test(axis === "x" ? s.overflowX : s.overflowY);
  const hides = (s: CSSStyleDeclaration, axis: "x" | "y") => /hidden|clip/.test(axis === "x" ? s.overflowX : s.overflowY);
  // The part of a leaf's text that its ancestors let through: text cut by a cell is not drawn over the next cell.
  const shown = new Map<Leaf, { left: number; right: number; top: number; bottom: number }>();
  const visiblePart = (leaf: Leaf) => {
    const box = { left: leaf.box.left, right: leaf.box.right, top: leaf.box.top, bottom: leaf.box.bottom };
    for (let up: Element | null = leaf.element; up && up !== document.body; up = up.parentElement) {
      const s = getComputedStyle(up);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const frame = up.getBoundingClientRect();
      if (s.overflowX !== "visible") (box.left = Math.max(box.left, frame.left)), (box.right = Math.min(box.right, frame.right));
      if (s.overflowY !== "visible") (box.top = Math.max(box.top, frame.top)), (box.bottom = Math.min(box.bottom, frame.bottom));
    }
    return box;
  };
  for (const leaf of leaves) {
    if (leaf.element instanceof SVGElement) continue;
    let cut: "clipped" | "truncated" | undefined;
    let scrollable = false;
    for (let up: Element | null = leaf.element; up && up !== document.body; up = up.parentElement) {
      const s = up === leaf.element ? leaf.style : getComputedStyle(up);
      const frame = up.getBoundingClientRect();
      if (scrolls(s, "x") || scrolls(s, "y")) {
        scrollable = true;
        break;
      }
      const overX = hides(s, "x") && (leaf.box.right > frame.right + 2 || leaf.box.left < frame.left - 2);
      const overY = hides(s, "y") && leaf.box.bottom > frame.bottom + 4;
      if (overX || overY) {
        cut = s.textOverflow === "ellipsis" || (s as unknown as { webkitLineClamp?: string }).webkitLineClamp !== "none" ? "truncated" : "clipped";
        break;
      }
    }
    shown.set(leaf, visiblePart(leaf));
    if (cut) add(cut, leaf.text);
    else if (!scrollable && leaf.box.right > view + 2 && leaf.style.position !== "fixed") add("offPage", leaf.text);
    const size = Number.parseFloat(leaf.style.fontSize);
    if (size > 0 && size < 11) add("tiny", `${leaf.text} (${size}px)`);
  }

  // Text drawn over other text: two boxes of text that share a good part of the smaller one, neither inside the other.
  const shrunk = (b: { left: number; right: number; top: number; bottom: number }) => ({ left: b.left + 1, right: b.right - 1, top: b.top + (b.bottom - b.top) * 0.15, bottom: b.bottom - (b.bottom - b.top) * 0.15 });
  const shared = (a: ReturnType<typeof shrunk>, b: ReturnType<typeof shrunk>) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w <= 0 || h <= 0) return 0;
    return (w * h) / Math.max(1, Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  };
  const sorted = leaves.map((l) => ({ leaf: l, box: shrunk(shown.get(l) ?? l.box) })).filter((l) => l.box.right - l.box.left > 2 && l.box.bottom - l.box.top > 2).sort((a, b) => a.box.top - b.box.top);
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j]!.box.top < sorted[i]!.box.bottom; j++) {
      const a = sorted[i]!;
      const b = sorted[j]!;
      if (a.leaf.element.contains(b.leaf.element) || b.leaf.element.contains(a.leaf.element)) continue;
      if (shared(a.box, b.box) >= 0.3) add("overlap", a.leaf.text, b.leaf.text);
    }
  }

  // Chart labels on a canvas: one over another, or past the canvas's edge.
  let canvasLabels = 0;
  const map = (window as unknown as { __benchCanvasBoxes?: Map<HTMLCanvasElement, { text: string; x0: number; y0: number; x1: number; y1: number; turned: boolean; cut: boolean }[]> }).__benchCanvasBoxes;
  for (const [canvas, list] of map ?? []) {
    const frame = canvas.getBoundingClientRect();
    if (!canvas.isConnected || frame.width < 160 || frame.height < 90 || !canvas.checkVisibility?.({ checkVisibilityCSS: true })) continue;
    // The last drawing of each string at each place: a chart that animates in draws a label many times.
    const last = new Map<string, (typeof list)[number]>();
    for (const b of list) last.set(`${b.text}@${Math.round(b.x0 / 4)},${Math.round(b.y0 / 4)}`, b);
    const drawn = [...last.values()];
    canvasLabels += drawn.length;
    for (const b of drawn) if (b.cut) add("chartCut", b.text);
    const level = drawn.filter((b) => !b.turned).map((b) => ({ text: b.text, box: shrunk({ left: b.x0, right: b.x1, top: b.y0, bottom: b.y1 }) })).sort((a, b) => a.box.top - b.box.top);
    for (let i = 0; i < level.length; i++) {
      for (let j = i + 1; j < level.length && level[j]!.box.top < level[i]!.box.bottom; j++) {
        if (level[i]!.text === level[j]!.text && shared(level[i]!.box, level[j]!.box) > 0.9) continue; // the same label drawn twice in place
        if (shared(level[i]!.box, level[j]!.box) >= 0.3) add("chartOverlap", level[i]!.text, level[j]!.text);
      }
    }
  }

  const distinct = (pick: (l: Leaf) => string) => new Set(leaves.map(pick)).size;
  return {
    overflowX,
    findings,
    counts,
    // What a page looks like, as sets: two builds of one brief are compared on these (repeatability).
    look: (() => {
      const set = (pick: (l: Leaf) => string) => [...new Set(leaves.map(pick))].sort();
      const fills = new Set<string>();
      for (const el of document.querySelectorAll("body, body *")) {
        const r = el.getBoundingClientRect();
        if (r.width < 40 || r.height < 20) continue;
        const bg = getComputedStyle(el).backgroundColor;
        if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") fills.add(bg);
      }
      const big = (sel: string) => [...document.querySelectorAll(sel)].filter((el) => { const r = el.getBoundingClientRect(); return r.width >= 150 && r.height >= 100; }).length;
      return {
        sizes: set((l) => l.style.fontSize), families: set((l) => l.style.fontFamily.split(",")[0]!.trim().toLowerCase().replace(/["']/g, "")), colors: set((l) => l.style.color), fills: [...fills].sort(),
        headings: document.querySelectorAll("h1, h2, h3, h4").length, tables: document.querySelectorAll("table, [role='grid'], [role='table']").length, charts: big("canvas") + big("svg"),
        height: Math.round(document.documentElement.scrollHeight), words: leaves.reduce((n, l) => n + l.text.split(" ").length, 0),
      };
    })(),
    measures: { textLeaves: leaves.length, fontSizes: distinct((l) => l.style.fontSize), fontFamilies: distinct((l) => l.style.fontFamily.split(",")[0]!.trim().toLowerCase()), textColors: distinct((l) => l.style.color), canvasLabels },
  };
};

/** Opens the page afresh at each width and writes what was found beside its screenshot (`<shot>.defects.json`). */
export async function recordDefects(browser: Browser, url: string, shot: string, settle: (page: import("playwright").Page) => Promise<void>): Promise<void> {
  const out: Record<string, DefectReport | { error: string }> = {};
  for (const [name, viewport] of Object.entries(DEFECT_VIEWPORTS)) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: "light", locale: "en-US" });
    try {
      await context.addInitScript(CANVAS_BOX_HOOK);
      const page = await context.newPage();
      await page.goto(url, { waitUntil: "load", timeout: 45_000 });
      await settle(page);
      await page.waitForTimeout(1200); // charts finish animating in
      out[name] = await page.evaluate(findDefectsInPage);
      if (name === "phone") {
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width: viewport.width, height: Math.min(height, 5000) });
        await page.waitForTimeout(900);
        await page.screenshot({ path: shot.replace(/\.jpg$/, ".phone.jpg"), type: "jpeg", quality: 70 });
      }
    } catch (error) {
      out[name] = { error: String(error).slice(0, 200) };
    } finally {
      await context.close();
    }
  }
  writeFileSync(shot.replace(/\.jpg$/, ".defects.json"), JSON.stringify(out, null, 1));
}
