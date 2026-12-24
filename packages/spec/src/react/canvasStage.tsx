import { CANVAS_GRID, type CanvasCopy, type CanvasDocument, type CanvasEdit, type CanvasItem, type Catalog, canvasItemComponents, copyCanvasItem, editCanvas, freshCanvasGroup, pasteCanvasItem, withCanvasGroups } from "@surfaces-ui/document";
import { type CanvasViewProps, type ComponentRenderer, CanvasView as RuntimeCanvasView } from "@surfaces-ui/runtime";
import { type ClipboardEvent, type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { type CanvasGrip, type CanvasGuide, dragCanvasItem } from "../canvasSnap.js";
import { type MakeTable, makeCanvasComponent } from "../canvasMake.js";
import { type AddImage, type CanvasImage, pictureItem } from "./canvasPanel.js";
import { SurfaceImages, SurfaceTheme } from "./Surface.js";

/** `CanvasView` from `@surfaces-ui/runtime`, themed and resolving images as `SurfaceView` does here. */
export function CanvasView(props: CanvasViewProps) {
  return <RuntimeCanvasView {...props} themeScope={props.themeScope ?? SurfaceTheme} imageScope={props.imageScope ?? SurfaceImages} />;
}

export interface CanvasStageProps extends Pick<CanvasViewProps, "themeScope" | "imageScope" | "resolveImage"> {
  canvas: CanvasDocument;
  /** Called with the canvas after each change a person made, already checked against the catalog. */
  onCanvas(canvas: CanvasDocument): void;
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  /** The id of the selected item, and what to call when a person selects one or none. */
  selected: string | undefined;
  onSelect(id: string | undefined): void;
  /**
   * Everything selected, where the host keeps it (to show a panel for several at once): the ids, `selected` among
   * them, and what to call when they change. Left out, the stage keeps them itself.
   */
  group?: readonly string[];
  onGroup?(ids: string[]): void;
  /** Draw the grid. */
  grid: boolean;
  /** Snap to the grid and to the edges and middles of the board and of other items. Alt held while dragging turns it off for that drag. */
  snap: boolean;
  /** Lets a person drop a picture file from their computer onto the canvas, where it lands. */
  onAddImage?: AddImage;
  /** The host's data and pictures: what a component dragged here from a library (`ComponentLibrary`) is pointed at. */
  tables?: readonly MakeTable[];
  images?: readonly CanvasImage[];
  /** Told what a change did, or why it was refused, for a status line. */
  say?(status: { text: string; error?: boolean }): void;
}

/** How a component dragged from a library is named while it is dragged: the data is its name in the catalog. */
export const DRAGGED_COMPONENT = "application/x-surfaces-component";

const GRIPS: CanvasGrip[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const GRIP_NAMES: Record<string, string> = { nw: "top left corner", n: "top edge", ne: "top right corner", e: "right edge", se: "bottom right corner", s: "bottom edge", sw: "bottom left corner", w: "left edge" };

/** The words of a component that can be typed over on the canvas: the prop that holds them. */
const TYPED: Record<string, string> = { Text: "text", Markdown: "text", Stat: "value" };

/** One piece of an item's words that can be typed over: whose prop it is, and the element that draws it. */
interface Words {
  component: string;
  prop: string;
  value: string;
  /** The element that draws the words. None for Markdown, which is typed as written over the whole item. */
  holder?: HTMLElement;
}

const hostOf = (board: HTMLElement, item: string) => [...board.querySelectorAll<HTMLElement>("[data-item]")].find((each) => each.dataset.item === item);

/**
 * Every piece of an item's words that can be typed over, in the order they are drawn: each text a component holds
 * that the page shows as it is (a heading, a number and its label, a card's title and its text, a chart's title),
 * found by matching what is drawn to what is held, so it works for any catalog. Markdown comes last, typed whole.
 */
function wordsOf(board: HTMLElement | null, canvas: CanvasDocument, item: string): Words[] {
  const parts = canvasItemComponents(canvas, item) as (CanvasDocument["components"][number] & Record<string, unknown>)[];
  const held = parts.flatMap((part) =>
    part.component === "Markdown"
      ? []
      : Object.entries(part)
          .filter(([prop, value]) => prop !== "id" && prop !== "component" && typeof value === "string" && value.trim())
          .map(([prop, value]) => ({ component: part.id, prop, value: value as string })),
  );
  const host = board ? hostOf(board, item) : undefined;
  const own = (each: HTMLElement) => [...each.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim());
  const found: Words[] = [];
  for (const holder of host ? [...host.querySelectorAll<HTMLElement>("*")].filter(own) : []) {
    const at = held.findIndex((each) => each.value.trim() === holder.textContent?.trim());
    if (at >= 0) found.push({ ...held.splice(at, 1)[0]!, holder });
  }
  // Not drawn yet (or drawn some other way): the words a known component holds can still be typed over.
  for (const part of parts) {
    const prop = TYPED[part.component];
    if (!prop || typeof part[prop] !== "string") continue;
    if (part.component === "Markdown" || !found.some((each) => each.component === part.id && each.prop === prop)) found.push({ component: part.id, prop, value: part[prop] as string });
  }
  return found;
}

/**
 * How words are drawn, read from the element that draws them, so the box they are typed in looks the same: its
 * type, and where it sits inside the item. Sizes are divided by the board's scale, since the box is inside the
 * board too.
 */
function wordsLook(board: HTMLElement, item: string, holder: HTMLElement | undefined, zoomed = 1, others: HTMLElement[] = []): CSSProperties {
  const host = hostOf(board, item);
  if (!host || !holder) return {};
  const look = getComputedStyle(holder);
  const scale = host.getBoundingClientRect().width / host.offsetWidth || 1;
  const outer = host.getBoundingClientRect();
  const inner = holder.getBoundingClientRect();
  // The box stops where the item's next words start, so they stay in view: a label's box leaves its number.
  const below = others.map((each) => each.getBoundingClientRect().top).filter((top) => top >= inner.bottom - 1);
  return {
    ...(below.length > 0 ? { maxHeight: Math.max((Math.min(...below) - inner.top) / scale, 8) } : {}),
    fontFamily: look.fontFamily,
    // The words are drawn at the item's scale; the box they are typed in is not inside the item.
    fontSize: `calc(${look.fontSize} * ${zoomed})`,
    fontWeight: look.fontWeight,
    fontStyle: look.fontStyle,
    lineHeight: look.lineHeight === "normal" ? "normal" : `calc(${look.lineHeight} * ${zoomed})`,
    letterSpacing: look.letterSpacing,
    textAlign: look.textAlign as CSSProperties["textAlign"],
    color: look.color,
    paddingLeft: Math.max(0, (inner.left - outer.left) / scale),
    paddingTop: Math.max(0, (inner.top - outer.top) / scale),
  };
}

/** How a copied item is named on the clipboard, beside its words as plain text. */
const COPIED = "application/x-surfaces-canvas-item";
// The last item copied, for where the clipboard will not carry one (another kind of data is refused, or no event).
let lastCopy: CanvasCopy[] = [];

interface Drag {
  pointer: number;
  from: CanvasItem;
  /** The other selected items, moved along with the one that is dragged. */
  others: CanvasItem[];
  /** Pressed with nothing else held, on one of several selected: let go without moving, it alone stays selected. */
  alone: boolean;
  /** Sizing several at once: `from` is the box they span, and each keeps its share of it. */
  spanned?: boolean;
  grip: CanvasGrip;
  startX: number;
  startY: number;
  moved: boolean;
}

/**
 * A canvas a person arranges by hand: press an item to select it, drag it to move it, drag a handle to size it.
 * With snapping on it is drawn to the grid and to the edges and middles of the board and the other items, and the
 * line it took is shown. Everything a pointer does the keyboard does: Tab reaches each item, the arrow keys move
 * it a grid step (Shift sizes it, Alt goes one unit at a time), `[` and `]` send it back and bring it forward,
 * Delete removes it, Escape lets go. Several can be selected at once (Shift or Cmd with a press, a drag over empty
 * board, Cmd+A for all) and are then moved, copied, cut, duplicated and removed together. Each change is a `CanvasEdit` applied with `editCanvas`: one the catalog
 * refuses is said and not made.
 */
export function CanvasStage({ canvas, onCanvas, catalog, renderers, selected, onSelect, group: givenGroup, onGroup, grid, snap, onAddImage, tables, images, say, themeScope, imageScope, resolveImage }: CanvasStageProps) {
  const board = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  // The item as it is while it is dragged: drawn at once, written to the document when the pointer lifts.
  const [drafts, setDrafts] = useState<CanvasItem[]>([]);
  // Everything selected. `selected` is the one the panel shows; the rest are kept here, and let go of when the
  // selection is changed from outside to something that is not among them.
  const [ownGroup, setOwnGroup] = useState<string[]>([]);
  const group = givenGroup ?? ownGroup;
  const setGroup = (next: string[]) => {
    setOwnGroup(next);
    onGroup?.(next);
  };
  const ids = selected ? (group.includes(selected) ? group.filter((id) => canvas.items.some((item) => item.id === id)) : [selected]) : [];
  const choose = (picked: string[], primary = picked.at(-1)) => {
    // What is grouped with one of them comes too: a group is selected as one.
    const next = withCanvasGroups(canvas, picked);
    setGroup(next);
    onSelect(primary);
    if (next.length > 1) say?.({ text: `${next.length} selected. They move, copy and remove together.` });
  };
  // A box dragged over empty board, in the canvas's units: what it touches is selected.
  const band = useRef<{ pointer: number; x: number; y: number; keep: string[] } | undefined>(undefined);
  const [banded, setBanded] = useState<{ x: number; y: number; w: number; h: number }>();
  const [guides, setGuides] = useState<CanvasGuide[]>([]);
  // The words being typed over on the canvas: whose, and as they stand.
  const [typing, setTyping] = useState<{ item: string; component: string; prop: string; value: string; look: CSSProperties }>();
  /**
   * Starts typing over an item's words: the ones under the pointer where it was a double click, else the ones
   * after `after` (Tab goes through them), else its first.
   */
  const type = (item: CanvasItem, at?: { x: number; y: number }, after?: { component: string; prop: string; back?: boolean }) => {
    const all = wordsOf(board.current, canvas, item.id);
    const inside = (each: Words) => {
      const box = each.holder?.getBoundingClientRect();
      return box && at && at.x >= box.left && at.x <= box.right && at.y >= box.top && at.y <= box.bottom;
    };
    const from = after ? all.findIndex((each) => each.component === after.component && each.prop === after.prop) : -1;
    const words = after
      ? all.length > 1
        ? all[(from + (after.back ? -1 : 1) + all.length) % all.length]
        : undefined
      : ((at ? all.find(inside) : undefined) ??
        // Nowhere in particular: the words the item is for (a number before its label), else its first.
        all.find((each) => {
          const part = canvas.components.find((component) => component.id === each.component);
          return part && TYPED[part.component] === each.prop;
        }) ??
        all[0]);
    if (!words) return after ? undefined : say?.({ text: "This has no words to type over. Change it in the panel." });
    const look = board.current ? wordsLook(
          board.current,
          item.id,
          words.holder,
          item.scale ?? 1,
          all.flatMap((each) => (each.holder && each !== words ? [each.holder] : [])),
        ) : {};
    setTyping({ item: item.id, component: words.component, prop: words.prop, value: words.value, look });
  };
  // The words to go to once the ones just typed are kept and drawn (Tab).
  const next = useRef<{ item: string; component: string; prop: string; back: boolean } | undefined>(undefined);
  useEffect(() => {
    const to = next.current;
    if (!to || typing) return;
    next.current = undefined;
    const item = canvas.items.find((each) => each.id === to.item);
    if (item) type(item, undefined, to);
  });
  // The words as they stand, read when they are kept: once only, however many ways typing ends at once (a press
  // elsewhere, then the box losing its place).
  const live = useRef(typing);
  live.current = typing;
  const typed = (keep: boolean) => {
    const now = live.current;
    live.current = undefined;
    setTyping(undefined);
    if (!now || !keep) return;
    const before = canvas.components.find((component) => component.id === now.component) as Record<string, unknown> | undefined;
    if (before?.[now.prop] !== now.value) apply([{ op: "update", id: now.component, props: { [now.prop]: now.value } }], "Changed.");
    if (!next.current) board.current?.focus({ preventScroll: true });
  };
  // Words typed as Markdown can be marked up in place: bold, italic, a list.
  const box = useRef<HTMLTextAreaElement>(null);
  const formatted = typing ? canvas.components.find((component) => component.id === typing.component)?.component === "Markdown" : false;
  const format = (how: "bold" | "italic" | "list") => {
    const field = box.current;
    if (!field || !typing) return;
    const { selectionStart: from, selectionEnd: to, value } = field;
    let next: string;
    let select: [number, number];
    if (how === "list") {
      // Every line the selection touches becomes a point, or stops being one where all of them are.
      const start = value.lastIndexOf("\n", from - 1) + 1;
      const end = value.indexOf("\n", to) < 0 ? value.length : value.indexOf("\n", to);
      const lines = value.slice(start, end).split("\n");
      const all = lines.every((line) => /^\s*[-*+]\s/.test(line) || !line.trim());
      const changed = lines.map((line) => (!line.trim() ? line : all ? line.replace(/^(\s*)[-*+]\s+/, "$1") : /^\s*[-*+]\s/.test(line) ? line : `- ${line}`)).join("\n");
      next = value.slice(0, start) + changed + value.slice(end);
      select = [start, start + changed.length];
    } else {
      const mark = how === "bold" ? "**" : "*";
      const chosen = value.slice(from, to);
      const marked = value.slice(from - mark.length, from) === mark && value.slice(to, to + mark.length) === mark && (how === "bold" || value.slice(from - 2, from) !== "**");
      if (marked) {
        next = value.slice(0, from - mark.length) + chosen + value.slice(to + mark.length);
        select = [from - mark.length, to - mark.length];
      } else {
        const words = chosen || (how === "bold" ? "bold" : "italic");
        next = value.slice(0, from) + mark + words + mark + value.slice(to);
        select = [from + mark.length, from + mark.length + words.length];
      }
    }
    setTyping({ ...typing, value: next });
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(select[0], select[1]);
    });
  };
  const step = canvas.grid ?? CANVAS_GRID;
  const shown: CanvasDocument = drafts.length > 0 ? { ...canvas, items: canvas.items.map((item) => drafts.find((draft) => draft.id === item.id) ?? item) } : canvas;
  const current = shown.items.find((item) => item.id === selected);

  const apply = (edits: CanvasEdit[], done: string) => {
    const result = editCanvas(canvas, edits, catalog);
    if (result.issues.length > 0) return say?.({ text: result.issues[0]!.message, error: true });
    onCanvas(result.canvas);
    say?.({ text: done });
  };

  /** A pointer's place on the board, in the canvas's units, whatever size the board is drawn at. */
  const units = (event: PointerEvent) => {
    const box = board.current!.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * canvas.width, y: ((event.clientY - box.top) / box.height) * canvas.height };
  };

  const begin = (event: PointerEvent<HTMLElement>, item: CanvasItem, grip: CanvasGrip) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    board.current?.focus({ preventScroll: true });
    if (grip === "move" && (event.shiftKey || event.metaKey || event.ctrlKey)) {
      // Shift or Cmd with a press adds it to what is selected, or takes it out.
      const mates = withCanvasGroups(canvas, [item.id]);
      return choose(ids.includes(item.id) ? ids.filter((id) => !mates.includes(id)) : [...ids, item.id]);
    }
    const together = grip === "move" && ids.length > 1 && ids.includes(item.id);
    if (together) onSelect(item.id);
    else choose([item.id]);
    const at = units(event);
    const others = together ? canvas.items.filter((each) => each.id !== item.id && ids.includes(each.id)) : [];
    drag.current = { pointer: event.pointerId, from: item, others, alone: together, grip, startX: at.x, startY: at.y, moved: false };
    board.current?.setPointerCapture?.(event.pointerId);
  };
  /** A handle of the box several selected items span: dragging it sizes them all, each keeping its share. */
  const beginSpan = (event: PointerEvent<HTMLElement>, span: CanvasItem, grip: CanvasGrip) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    board.current?.focus({ preventScroll: true });
    const at = units(event);
    drag.current = { pointer: event.pointerId, from: span, others: canvas.items.filter((each) => ids.includes(each.id)), alone: false, spanned: true, grip, startX: at.x, startY: at.y, moved: false };
    board.current?.setPointerCapture?.(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    const box = band.current;
    if (box && event.pointerId === box.pointer) {
      const at = units(event);
      setBanded({ x: Math.min(box.x, at.x), y: Math.min(box.y, at.y), w: Math.abs(at.x - box.x), h: Math.abs(at.y - box.y) });
      return;
    }
    const now = drag.current;
    if (!now || event.pointerId !== now.pointer) return;
    const at = units(event);
    const dx = at.x - now.startX;
    const dy = at.y - now.startY;
    // A press that barely moves is a selection, not a move.
    if (!now.moved && Math.hypot(dx, dy) < 2) return;
    now.moved = true;
    const next = dragCanvasItem(canvas, now.from, now.grip, dx, dy, { snap: snap && !event.altKey });
    if (now.spanned) {
      // Each keeps its share of the box, across and down.
      const to = next.item;
      const fx = to.w / now.from.w;
      const fy = to.h / now.from.h;
      setDrafts(
        now.others.map((each) => ({
          ...each,
          x: Math.round(to.x + (each.x - now.from.x) * fx),
          y: Math.round(to.y + (each.y - now.from.y) * fy),
          w: Math.max(8, Math.round(each.w * fx)),
          h: Math.max(8, Math.round(each.h * fy)),
        })),
      );
      setGuides(next.guides);
      return;
    }
    // The rest go as far as the dragged one did, each kept on the board.
    const byX = next.item.x - now.from.x;
    const byY = next.item.y - now.from.y;
    setDrafts([next.item, ...now.others.map((each) => ({ ...each, x: Math.max(0, Math.min(each.x + byX, canvas.width - each.w)), y: Math.max(0, Math.min(each.y + byY, canvas.height - each.h)) }))]);
    setGuides(next.guides);
  };
  const end = (event: PointerEvent, commit: boolean) => {
    const box = band.current;
    if (box && event.pointerId === box.pointer) {
      band.current = undefined;
      board.current?.releasePointerCapture?.(event.pointerId);
      // From where the pointer is now, not the last box drawn: a quick drag ends before one is.
      const at = units(event);
      const area = { x: Math.min(box.x, at.x), y: Math.min(box.y, at.y), w: Math.abs(at.x - box.x), h: Math.abs(at.y - box.y) };
      setBanded(undefined);
      if (!commit || (area.w < 2 && area.h < 2)) return;
      const touched = canvas.items.filter((item) => item.x < area.x + area.w && item.x + item.w > area.x && item.y < area.y + area.h && item.y + item.h > area.y).map((item) => item.id);
      const all = [...box.keep.filter((id) => !touched.includes(id)), ...touched];
      if (all.length > 0) choose(all);
      return;
    }
    const now = drag.current;
    if (!now || event.pointerId !== now.pointer) return;
    drag.current = undefined;
    board.current?.releasePointerCapture?.(event.pointerId);
    const to = drafts;
    setDrafts([]);
    setGuides([]);
    // One of several pressed and let go where it was: it alone stays selected.
    if (commit && !now.moved && now.alone) return choose([now.from.id]);
    if (!commit || !now.moved || to.length === 0) return;
    const { x, y, w, h } = to[0]!;
    apply(
      to.map((each) => ({ op: "place" as const, id: each.id, x: each.x, y: each.y, w: each.w, h: each.h })),
      now.spanned ? `Sized ${to.length} together.` : to.length > 1 ? `Moved ${to.length} together.` : now.grip === "move" ? `Moved to ${Math.round(x)}, ${Math.round(y)}.` : `Sized to ${Math.round(w)} by ${Math.round(h)}.`,
    );
  };

  /** A picture file let go over the board: added with its middle where it was dropped, kept on the board. */
  const dropFile = async (file: File, at: { x: number; y: number }) => {
    if (!onAddImage) return;
    try {
      const image = await onAddImage(file);
      let n = canvas.components.length + 1;
      while (canvas.components.some((component) => component.id === `item-${n}` || component.id.startsWith(`item-${n}-`))) n++;
      const id = `item-${n}`;
      const { component, w, h } = pictureItem(id, image, { w: Math.min(480, canvas.width), h: Math.min(320, canvas.height) });
      const placed = dragCanvasItem(canvas, { id, x: at.x - w / 2, y: at.y - h / 2, w, h }, "move", 0, 0, { snap });
      const result = editCanvas(canvas, [{ op: "add", item: placed.item, components: [component] }], catalog);
      if (result.issues.length > 0) return say?.({ text: result.issues[0]!.message, error: true });
      onCanvas(result.canvas);
      onSelect(id);
      say?.({ text: "Added your picture." });
    } catch (error) {
      say?.({ text: error instanceof Error ? error.message : String(error), error: true });
    }
  };

  /** A component dragged from a library and let go over the board: a new one, its middle where it was dropped. */
  const dropComponent = (kind: string, at: { x: number; y: number }) => {
    const made = makeCanvasComponent(kind, catalog, canvas, { ...(tables ? { tables } : {}), ...(images ? { images } : {}) });
    if ("problem" in made) return say?.({ text: made.problem, error: true });
    const id = made.components[0]!.id;
    const placed = dragCanvasItem(canvas, { id, x: Math.max(0, Math.min(at.x - made.w / 2, canvas.width - made.w)), y: Math.max(0, Math.min(at.y - made.h / 2, canvas.height - made.h)), w: made.w, h: made.h }, "move", 0, 0, { snap });
    const result = editCanvas(canvas, [{ op: "add", item: placed.item, components: made.components }], catalog);
    if (result.issues.length > 0) return say?.({ text: result.issues[0]!.message, error: true });
    onCanvas(result.canvas);
    setGroup([id]);
    onSelect(id);
    board.current?.focus({ preventScroll: true });
    say?.({ text: `Added a ${kind}. Drag it where you want it.` });
  };

  /** Puts copies on the board, selected: each where it was, stepped aside, so they keep their arrangement. */
  const paste = (copies: CanvasCopy[], done: string) => {
    let next = canvas;
    const made: string[] = [];
    // Copies of a group are a group of their own, not more of the one they were copied from.
    const groups = new Map<string, string>();
    for (const copy of copies) {
      const edit = pasteCanvasItem(next, copy);
      if (copy.item.group) {
        if (!groups.has(copy.item.group)) groups.set(copy.item.group, freshCanvasGroup(canvas, groups.values()));
        edit.item = { ...edit.item, group: groups.get(copy.item.group)! };
      }
      const result = editCanvas(next, [edit], catalog);
      if (result.issues.length > 0) return say?.({ text: result.issues[0]!.message, error: true });
      next = result.canvas;
      made.push(edit.item.id);
    }
    if (made.length === 0) return;
    onCanvas(next);
    setGroup(made);
    onSelect(made.at(-1));
    say?.({ text: done });
  };
  const copiesOf = (of: string[]) => canvas.items.flatMap((item) => (of.includes(item.id) ? [copyCanvasItem(canvas, item.id)!] : []));
  /** Copy and cut: what is selected goes to the clipboard, whole, with its words as plain text for anywhere else. */
  const copied = (event: ClipboardEvent, cut: boolean) => {
    const copies = typing ? [] : copiesOf(ids);
    if (copies.length === 0) return;
    event.preventDefault();
    lastCopy = copies;
    event.clipboardData.setData(COPIED, JSON.stringify(copies));
    event.clipboardData.setData(
      "text/plain",
      copies
        .flatMap((copy) => wordsOf(board.current, canvas, copy.item.id))
        .map((each) => each.value)
        .join("\n"),
    );
    if (cut) {
      apply(
        copies.map((copy) => ({ op: "remove" as const, id: copy.item.id })),
        "Cut.",
      );
      choose([]);
    } else say?.({ text: copies.length > 1 ? `Copied ${copies.length}.` : "Copied." });
  };
  /** Paste: copied items, else a picture, else plain words as a new piece of text. */
  const pasted = (event: ClipboardEvent) => {
    if (typing) return;
    const held = event.clipboardData.getData(COPIED);
    const picture = [...event.clipboardData.files].find((file) => file.type.startsWith("image/"));
    const words = event.clipboardData.getData("text/plain").trim();
    let copies: CanvasCopy[] = [];
    try {
      const read = held ? (JSON.parse(held) as CanvasCopy | CanvasCopy[]) : [];
      copies = Array.isArray(read) ? read : [read];
    } catch {
      copies = [];
    }
    if (copies.length > 0) {
      event.preventDefault();
      paste(copies, "Pasted.");
    } else if (picture && onAddImage) {
      event.preventDefault();
      void dropFile(picture, { x: canvas.width / 2, y: canvas.height / 2 });
    } else if (words && catalog.components.Text) {
      event.preventDefault();
      const w = Math.min(360, canvas.width);
      const h = Math.min(80, canvas.height);
      paste([{ item: { id: "words", x: Math.round((canvas.width - w) / 2), y: Math.round((canvas.height - h) / 2), w, h }, components: [{ id: "words", component: "Text", text: words }] }], "Pasted as text.");
    }
  };

  const keys = (event: KeyboardEvent) => {
    // Keys typed into the words on the canvas are the words' own.
    if (typing) return;
    if (event.key === "Escape") {
      if (drag.current) {
        drag.current = undefined;
        setDrafts([]);
        setGuides([]);
      } else choose([]);
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a" && canvas.items.length > 0) {
      event.preventDefault();
      return choose(
        canvas.items.map((each) => each.id),
        selected ?? canvas.items.at(-1)!.id,
      );
    }
    const item = canvas.items.find((each) => each.id === selected);
    if (!item) return;
    const many = canvas.items.filter((each) => ids.includes(each.id));
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
      // Duplicate: copies beside these, without touching the clipboard.
      event.preventDefault();
      paste(copiesOf(ids), "Duplicated.");
      return;
    }
    if (event.metaKey || event.ctrlKey) return;
    const index = canvas.items.indexOf(item);
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const arrow = arrows[event.key];
    if (event.key === "Enter") {
      event.preventDefault();
      type(item);
    } else if (arrow && many.length > 1) {
      // Several: each moves (or sizes) the same step, as far as the board lets it.
      event.preventDefault();
      const by = event.altKey ? 1 : step;
      apply(
        many.map((each) => {
          const { id, x, y, w, h } = dragCanvasItem(canvas, each, event.shiftKey ? "se" : "move", arrow[0] * by, arrow[1] * by, { snap: false }).item;
          return { op: "place" as const, id, x, y, w, h };
        }),
        event.shiftKey ? `Sized ${many.length} together.` : `Moved ${many.length} together.`,
      );
    } else if (arrow) {
      event.preventDefault();
      const by = event.altKey ? 1 : step;
      const next = dragCanvasItem(canvas, item, event.shiftKey ? "se" : "move", arrow[0] * by, arrow[1] * by, { snap: false });
      const { id, x, y, w, h } = next.item;
      apply([{ op: "place", id, x, y, w, h }], event.shiftKey ? `Sized to ${w} by ${h}.` : `Moved to ${x}, ${y}.`);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      apply(
        many.map((each) => ({ op: "remove" as const, id: each.id })),
        many.length > 1 ? `Removed ${many.length}.` : "Removed.",
      );
      choose([]);
    } else if (event.key === "]") apply([{ op: "order", id: item.id, index: index + 1 }], "Brought forward.");
    else if (event.key === "[") apply([{ op: "order", id: item.id, index: Math.max(0, index - 1) }], "Sent back.");
  };

  // The box several selected items span, as they are drawn now: it carries the handles that size them together.
  const spanned = shown.items.filter((item) => ids.length > 1 && ids.includes(item.id));
  const span: CanvasItem | undefined =
    spanned.length > 1
      ? (() => {
          const x = Math.min(...spanned.map((each) => each.x));
          const y = Math.min(...spanned.map((each) => each.y));
          return { id: "selection", x, y, w: Math.max(...spanned.map((each) => each.x + each.w)) - x, h: Math.max(...spanned.map((each) => each.y + each.h)) - y };
        })()
      : undefined;
  // Where the words being typed over start inside their item.
  const inX = Number(typing?.look.paddingLeft ?? 0);
  const inY = Number(typing?.look.paddingTop ?? 0);
  const overlay = (
    <>
      {grid ? <div className="sf-canvas-grid" aria-hidden="true" style={{ "--sf-canvas-step": `${step}px` } as CSSProperties} /> : null}
      {guides.map((guide) => (
        <div key={`${guide.axis}${guide.at}`} className="sf-canvas-guide" data-axis={guide.axis} aria-hidden="true" style={guide.axis === "x" ? { left: guide.at } : { top: guide.at }} />
      ))}
      {typing && current ? (
        <textarea
          ref={box}
          key={`${typing.component}:${typing.prop}`}
          className="sf-canvas-typing"
          aria-label="The words of the selected item"
          // biome-ignore lint/a11y/noAutofocus: a person asked to type here, by a double click or Enter.
          autoFocus
          // The box covers the words and what is under and beside them, not what is above: a number's label stays.
          style={{ ...typing.look, paddingLeft: 0, paddingTop: 0, left: current.x + inX, top: current.y + inY, width: Math.max(current.w - inX, 8), height: Math.max(current.h - inY, 8) }}
          value={typing.value}
          onChange={(event) => setTyping({ ...typing, value: event.target.value })}
          onFocus={(event) => {
            // Everything selected when typing starts; not again when a format button hands the keyboard back.
            if (!(event.relatedTarget as HTMLElement | null)?.closest?.(".sf-canvas-format")) event.target.select();
          }}
          onBlur={(event) => {
            if (!(event.relatedTarget as HTMLElement | null)?.closest?.(".sf-canvas-format")) typed(true);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (formatted && (event.metaKey || event.ctrlKey) && !event.altKey && (event.key.toLowerCase() === "b" || event.key.toLowerCase() === "i")) {
              event.preventDefault();
              return format(event.key.toLowerCase() === "b" ? "bold" : "italic");
            }
            if (event.key === "Escape") typed(false);
            else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) typed(true);
            else if (event.key === "Tab" && current && wordsOf(board.current, canvas, current.id).length > 1) {
              // Tab goes to the item's next words, keeping these.
              event.preventDefault();
              next.current = { item: current.id, component: typing.component, prop: typing.prop, back: event.shiftKey };
              typed(true);
            }
          }}
        />
      ) : null}
      {typing && current && formatted ? (
        <div className="sf-canvas-format" role="toolbar" aria-label="Format the words" data-below={current.y + inY < 40 ? "" : undefined} style={{ left: current.x + inX, top: current.y + inY < 40 ? current.y + current.h : current.y + inY }} onPointerDown={(event) => event.stopPropagation()}>
          {(
            [
              ["bold", "B", "Bold (Cmd+B)"],
              ["italic", "I", "Italic (Cmd+I)"],
              ["list", "•", "A list of points"],
            ] as const
          ).map(([how, sign, label]) => (
            <button key={how} type="button" data-format={how} aria-label={label} title={label} onPointerDown={(event) => event.preventDefault()} onClick={() => format(how)}>
              {sign}
            </button>
          ))}
        </div>
      ) : null}
      {banded ? <div className="sf-canvas-band" aria-hidden="true" style={{ left: banded.x, top: banded.y, width: banded.w, height: banded.h }} /> : null}
      {typing
        ? null
        : shown.items
            .filter((item) => item.id !== selected && ids.includes(item.id))
            .map((item) => <div key={item.id} className="sf-canvas-selection" data-also="" style={{ left: item.x, top: item.y, width: item.w, height: item.h }} />)}
      {span && !typing ? (
        <div className="sf-canvas-selection" data-span="" style={{ left: span.x, top: span.y, width: span.w, height: span.h }}>
          {GRIPS.map((grip) => (
            <span key={grip} className="sf-canvas-handle" data-grip={grip} aria-hidden="true" title={`Drag the ${GRIP_NAMES[grip]} to size them together`} onPointerDown={(event) => beginSpan(event, span, grip)} />
          ))}
        </div>
      ) : null}
      {current && !typing ? (
        <div className="sf-canvas-selection" style={{ left: current.x, top: current.y, width: current.w, height: current.h }}>
          {(ids.length > 1 ? [] : GRIPS).map((grip) => (
            <span key={grip} className="sf-canvas-handle" data-grip={grip} aria-hidden="true" title={`Drag the ${GRIP_NAMES[grip]} to size it`} onPointerDown={(event) => begin(event, current, grip)} />
          ))}
        </div>
      ) : null}
    </>
  );

  return (
    <RuntimeCanvasView
      canvas={shown}
      catalog={catalog}
      renderers={renderers}
      resolveImage={resolveImage}
      themeScope={themeScope ?? SurfaceTheme}
      imageScope={imageScope ?? SurfaceImages}
      className="sf-canvas-edit"
      boardRef={board}
      boardProps={{
        tabIndex: 0,
        "aria-label": `${canvas.title}: canvas. Tab to an item; the arrow keys move it, Shift with them sizes it.`,
        onKeyDown: keys,
        // A press anywhere else on the board keeps the words being typed, before it selects or lets go of anything:
        // the box is taken away with the selection, and would take the words with it.
        onCopy: (event) => copied(event, false),
        onCut: (event) => copied(event, true),
        onPaste: pasted,
        onPointerDownCapture: (event) => {
          if (typing && !(event.target as HTMLElement).classList.contains("sf-canvas-typing") && !(event.target as HTMLElement).closest(".sf-canvas-format")) typed(true);
        },
        onPointerDown: (event) => {
          if (event.button !== 0 || !(event.target === event.currentTarget || (event.target as HTMLElement).classList.contains("sf-canvas-grid"))) return;
          // Empty board: lets go of what is selected (Shift keeps it), and a drag from here selects what it touches.
          const keep = event.shiftKey ? ids : [];
          if (!event.shiftKey) choose([]);
          const at = units(event);
          band.current = { pointer: event.pointerId, x: at.x, y: at.y, keep };
          board.current?.setPointerCapture?.(event.pointerId);
        },
        // On the board, not on each item: while a press is held the board has the pointer, so the second click of a
        // double click is the board's. The item is found from where it was.
        onDoubleClick: (event) => {
          const box = board.current!.getBoundingClientRect();
          const x = ((event.clientX - box.left) / box.width) * canvas.width;
          const y = ((event.clientY - box.top) / box.height) * canvas.height;
          const under = [...canvas.items].reverse().find((item) => x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h);
          if (!under) return;
          choose([under.id]);
          type(under, { x: event.clientX, y: event.clientY });
        },
        onPointerMove: move,
        onPointerUp: (event) => end(event, true),
        onPointerCancel: (event) => end(event, false),
        onDragOver: (event) => {
          const types = [...event.dataTransfer.types];
          if (types.includes(DRAGGED_COMPONENT) || (onAddImage && types.includes("Files"))) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }
        },
        onDrop: (event) => {
          const area = board.current!.getBoundingClientRect();
          const at = { x: ((event.clientX - area.left) / area.width) * canvas.width, y: ((event.clientY - area.top) / area.height) * canvas.height };
          const kind = event.dataTransfer.getData(DRAGGED_COMPONENT);
          if (kind) {
            event.preventDefault();
            return dropComponent(kind, at);
          }
          const file = onAddImage ? [...event.dataTransfer.files].find((each) => each.type.startsWith("image/")) : undefined;
          if (!file) return;
          event.preventDefault();
          void dropFile(file, at);
        },
      }}
      itemProps={(item) => {
        const component = canvas.components.find((each) => each.id === item.id);
        return {
          tabIndex: 0,
          role: "button",
          "aria-label": `${component?.component ?? "Item"} ${item.id}, at ${Math.round(item.x)}, ${Math.round(item.y)}, ${Math.round(item.w)} by ${Math.round(item.h)}`,
          "aria-pressed": ids.includes(item.id),
          "data-selected": ids.includes(item.id) ? "" : undefined,
          onPointerDown: (event) => begin(event, item, "move"),
          onFocus: () => {
            if (!drag.current && !ids.includes(item.id)) choose([item.id]);
          },
        };
      }}
      overlay={overlay}
    />
  );
}
