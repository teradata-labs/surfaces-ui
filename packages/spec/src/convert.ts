import { type CanvasDocument, type PageDocument, type PageToCanvasOptions, type SurfaceComponent, canvasToPage, pageToCanvas } from "@surfaces-ui/document";

/*
 * A page as a canvas and a canvas as a page, for this library's catalogs: `pageToCanvas` and `canvasToPage` told
 * which containers are which (Column, Row, Grid) and roughly how tall each component draws.
 */

const HEADINGS: Record<string, number> = { h1: 44, h2: 36, h3: 30, h4: 26, h5: 24, caption: 18 };
const lines = (text: unknown, width: number, perLine = 7.5) =>
  String(typeof text === "string" ? text : "")
    .split("\n")
    .reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * perLine) / Math.max(40, width))), 0);
const numbers = (value: unknown): number[] | undefined => (Array.isArray(value) && value.every((each) => typeof each === "number") ? (value as number[]) : undefined);

/** Roughly how tall a component of these catalogs draws at a width. An estimate: a person adjusts it on the canvas. */
export function estimatedHeight(component: SurfaceComponent, width: number, components: ReadonlyMap<string, SurfaceComponent>): number {
  switch (component.component) {
    case "Text": {
      const line = HEADINGS[String(component.variant)] ?? 24;
      return lines(component.text, width, line * 0.5) * line + 8;
    }
    case "Markdown":
      return lines(component.text, width) * 26 + 12;
    case "Stat":
      return 100;
    case "Divider":
      return 20;
    case "Button":
      return 44;
    case "Image":
      return Math.round(Math.min(360, (width * 9) / 16));
    case "Chart":
      return (typeof component.height === "number" ? component.height : 320) + 20;
    case "Table":
    case "DataTable":
      return 320;
    case "Card": {
      const child = typeof component.child === "string" ? components.get(component.child) : undefined;
      return (child ? estimatedHeight(child, width - 32, components) : 80) + 34;
    }
    default:
      return 120;
  }
}

export type CanvasFromPageOptions = Partial<PageToCanvasOptions>;

/** A page of this library's catalogs as a canvas a person can then arrange freely: its Columns, Rows and Grids taken apart. */
export function canvasFromPage(page: PageDocument, options: CanvasFromPageOptions = {}): CanvasDocument {
  return pageToCanvas(page, { columns: ["Column"], rows: ["Row"], grids: ["Grid"], sharesOf: (component) => numbers(component.widths), heightOf: estimatedHeight, ...options });
}

/** A canvas as a page that reflows: Columns and Rows in its reading order, a Row keeping the share of the width each thing had. A canvas made from a page keeps that page's own containers. */
export function pageFromCanvas(canvas: CanvasDocument): PageDocument {
  return canvasToPage(canvas, {
    column: "Column",
    row: "Row",
    sharesOf: (component) => numbers(component.widths),
    rowProps: (widths, kept) => {
      const least = Math.min(...widths);
      const shares = widths.map((width) => Math.round((width / least) * 100) / 100);
      // A Grid's widths are one a column: a Grid that now holds one row of another length takes that many columns.
      return kept?.component === "Grid" ? { columns: Math.min(6, shares.length), widths: shares.slice(0, 6) } : { widths: shares };
    },
  });
}
