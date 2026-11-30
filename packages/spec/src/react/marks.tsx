import type { DropTarget, Rect } from "../drop.js";
import type { Shown } from "./measure.js";
import { useTopLayer } from "./topLayer.js";

/**
 * A host's own words for a target: by the pointer (and on the bands), or "column" for the few in the half a new column
 * would take. Nothing keeps the default.
 */
export type DropWords = (target: DropTarget, part: "pointer" | "column") => string | undefined;

/**
 * The marks for where a dragged component would land, drawn over the surface while it is dragged: the place as a line
 * the width of what is there, the container that takes it outlined and lightly tinted, short bars at the sides of what
 * the pointer is over where a column can go (the half of it the new column would take, as it will be, once the
 * pointer is there), and bands above and below everything for a page that lays out across. A line of words by the
 * pointer names the place. It is a fixed layer over the part of the surface in view that takes no pointer, and every
 * mark in it is positioned from where the surface was measured, so drawing it moves nothing. `useArrange` draws it; a
 * host drawing its own marks from `Shown` can use it too. `words` gives a host's own words for a target.
 */
export function ArrangeMarks({ shown, words }: { shown: Shown; words?: DropWords }) {
  const layer = useTopLayer<HTMLDivElement>();
  const at = (r: Rect) => ({ left: r.left - shown.view.left, top: r.top - shown.view.top, width: r.width, height: r.height });
  const t = shown.target;
  const say = (target: DropTarget) => words?.(target, "pointer") ?? target.text;
  const x = shown.x - shown.view.left;
  const y = shown.y - shown.view.top;
  // The words go by the pointer, kept in view: below it, and above it near the foot.
  const place = {
    left: Math.max(0, Math.min(x + 16, Math.max(0, shown.view.width - 320))),
    top: y + 92 > shown.view.height ? Math.max(0, y - 40) : Math.max(0, y + 44),
  };
  return (
    <div ref={layer} className="sf-arrange-marks" aria-hidden="true" style={{ left: shown.view.left, top: shown.view.top, width: shown.view.width, height: shown.view.height }}>
      {shown.container && <div className="sf-arrange-mark-container" style={at(shown.container)} />}
      {shown.columns.map((c) => (
        <div key={`${c.of} ${c.side}`} className="sf-arrange-mark-tab" data-side={c.side} data-over={(t?.kind === "beside" && t.of === c.of && t.side === c.side) || undefined} style={at(c.rect)} />
      ))}
      {t?.kind === "beside" && (
        <div className="sf-arrange-mark-half" data-side={t.side} style={at(clip(t.slot, shown.view))}>
          <span>{words?.(t, "column") ?? "New column"}</span>
        </div>
      )}
      {shown.bands &&
        (["above", "below"] as const).map((where) => (
          <div key={where} className="sf-arrange-mark-band" data-band={where} data-over={(t?.kind === "page" && t.where === where) || undefined} style={at(shown.bands![where])}>
            <span>{say({ kind: "page", where, slot: shown.bands![where], text: where === "above" ? "Above everything" : "Below everything" })}</span>
          </div>
        ))}
      {t?.kind === "place" && <div className="sf-arrange-mark-line" data-across={t.across || undefined} data-empty={t.empty || undefined} style={at(clip(t.slot, shown.view))} />}
      {t && (
        <p className="sf-arrange-mark-words" style={place}>
          {say(t)}
        </p>
      )}
    </div>
  );
}

/** Only the part of a tall element that is in view, so what is drawn on it is too. */
function clip(r: Rect, view: Rect): Rect {
  const top = Math.max(r.top, view.top);
  return { ...r, top, height: Math.max(0, Math.min(r.top + r.height, view.top + view.height) - top) };
}
