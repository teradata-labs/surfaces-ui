import { type CanvasDocument, type CanvasItem, type Catalog, canvasItemSurface, upgradeCanvas } from "@surfaces-ui/document";
import { type CSSProperties, type HTMLAttributes, type ReactNode, type Ref, useEffect, useMemo, useRef, useState } from "react";
import { type ComponentRenderer, SurfaceView, type SurfaceViewProps } from "./Surface.js";

export interface CanvasViewProps extends Pick<SurfaceViewProps, "themeScope" | "imageScope" | "resolveImage" | "onAction"> {
  canvas: CanvasDocument;
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  /** What the canvas is, for assistive technology. Left out, its title. */
  label?: string;
  /**
   * Drawn over the items, on the board and in its units: what an editor adds (a grid, guides, the selected item's
   * handles). It scales with the board.
   */
  overlay?: ReactNode;
  /** More props for an item's box: an editor's pointer handlers and its mark of what is selected. */
  itemProps?(item: CanvasItem): HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;
  /** The board itself, whose box on screen is the canvas at its drawn size: what an editor measures a pointer against. */
  boardRef?: Ref<HTMLDivElement>;
  /** More props for the board: an editor's handlers for a press on empty canvas, and keys. */
  boardProps?: HTMLAttributes<HTMLDivElement>;
  className?: string;
}

/**
 * Draws a canvas: a board of the canvas's own size, each item at its place on it, the whole scaled to the width it
 * is given. Nothing on it reflows, so it looks the same at every size, on screen and on paper. Each item is a
 * `SurfaceView` of its component, so everything a page's components do, a canvas's do.
 */
export function CanvasView({ canvas: given, catalog, renderers, label, overlay, itemProps, boardRef, boardProps, className, themeScope, imageScope, resolveImage, onAction }: CanvasViewProps) {
  const canvas = useMemo(() => upgradeCanvas(given), [given]);
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const width = element.clientWidth;
      if (width > 0) setZoom(Math.max(0.05, Math.round((width / canvas.width) * 1000) / 1000));
    };
    const watching = new ResizeObserver(measure);
    watching.observe(element);
    measure();
    return () => watching.disconnect();
  }, [canvas.width]);

  return (
    <div className={["sf-canvas", className].filter(Boolean).join(" ")} ref={box} style={{ aspectRatio: `${canvas.width} / ${canvas.height}` }} role="group" aria-label={label ?? canvas.title}>
      <div {...boardProps} className={["sf-canvas-board", boardProps?.className].filter(Boolean).join(" ")} ref={boardRef} style={{ width: canvas.width, height: canvas.height, zoom, "--sf-canvas-zoom": zoom } as CSSProperties}>
        {canvas.items.map((item) => {
          const more = itemProps?.(item);
          return (
            <div key={item.id} {...more} className={["sf-canvas-item sf-container", more?.className].filter(Boolean).join(" ")} data-item={item.id} style={{ left: item.x, top: item.y, width: item.w, height: item.h }}>
              {item.scale && item.scale !== 1 ? (
                // Larger or smaller inside the same box: the box keeps its place, what it holds is zoomed.
                <div className="sf-canvas-scaled" style={{ zoom: item.scale }}>
                  <SurfaceView surface={canvasItemSurface(canvas, item.id)} catalog={catalog} renderers={renderers} onAction={onAction} resolveImage={resolveImage} themeScope={themeScope} imageScope={imageScope} />
                </div>
              ) : (
                <SurfaceView surface={canvasItemSurface(canvas, item.id)} catalog={catalog} renderers={renderers} onAction={onAction} resolveImage={resolveImage} themeScope={themeScope} imageScope={imageScope} />
              )}
            </div>
          );
        })}
        {overlay}
      </div>
    </div>
  );
}
