import { type CanvasDocument, type Catalog, type ReportDocument, type Surface, canvasItemSurface, reportFigureSurface } from "@surfaces-ui/document";
import { type ComponentRenderer, type ImageResolver, SurfaceView } from "@surfaces-ui/runtime";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { type PptxPicture, pptxPictureOf } from "../pptx.js";

export interface SnapshotOptions {
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  resolveImage?: ImageResolver;
  /**
   * Puts what is drawn inside what the host's components need around them (its theme, its data source): the
   * picture is drawn apart from the page, so nothing the page provides reaches it otherwise.
   */
  wrap?(node: ReactNode): ReactNode;
  /** How long to wait for something to be drawn, in milliseconds. 4000 where none is given. */
  wait?: number;
}

/** A picture of a surface drawn out of sight at a size: what it paints on a `<canvas>` (a chart). Nothing where it paints none. */
async function snapshotSurface(surface: Surface, size: { w: number; h: number }, { catalog, renderers, resolveImage, wrap = (node) => node, wait = 4000 }: SnapshotOptions): Promise<PptxPicture | undefined> {
  if (typeof document === "undefined") return undefined;
  const holder = document.createElement("div");
  holder.setAttribute("aria-hidden", "true");
  Object.assign(holder.style, { position: "fixed", left: "-20000px", top: "0", width: `${size.w}px`, height: `${size.h}px`, overflow: "hidden", pointerEvents: "none" });
  document.body.append(holder);
  const root = createRoot(holder);
  try {
    root.render(wrap(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} {...(resolveImage ? { resolveImage } : {})} />));
    const until = Date.now() + wait;
    let painted: HTMLCanvasElement | undefined;
    while (Date.now() < until && !painted) {
      await new Promise((done) => setTimeout(done, 100));
      painted = [...holder.querySelectorAll("canvas")].find((each) => each.width > 0 && each.height > 0);
    }
    if (!painted) return undefined;
    // A chart draws itself in over a moment: the picture is of where it ends.
    await new Promise((done) => setTimeout(done, 1200));
    return await pptxPictureOf(painted);
  } finally {
    root.unmount();
    holder.remove();
  }
}

/**
 * A picture of one item of a canvas as it is drawn here, for `deckToPptx`'s `snapshot`: the item is drawn out of
 * sight at its own size, and what it paints on a `<canvas>` (a chart) is the picture. Something that paints none
 * (a table) answers nothing.
 */
export async function snapshotCanvasItem(canvas: CanvasDocument, itemId: string, options: SnapshotOptions): Promise<PptxPicture | undefined> {
  const item = canvas.items.find((each) => each.id === itemId);
  return item ? snapshotSurface(canvasItemSurface(canvas, itemId), item, options) : undefined;
}

/** A picture of one figure of a report as it is drawn here, for `reportToDocx`'s `snapshot`: drawn out of sight at the width of the text. */
export async function snapshotReportFigure(report: ReportDocument, component: string, options: SnapshotOptions): Promise<PptxPicture | undefined> {
  return report.components.some((each) => each.id === component) ? snapshotSurface(reportFigureSurface(report, component), { w: 720, h: 400 }, options) : undefined;
}
