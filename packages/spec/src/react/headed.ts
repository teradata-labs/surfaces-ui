import type { Surface } from "@surfaces-ui/document";
import { createContext } from "react";

/** The ids of the charts that already have a heading directly above them on the page: the chart's own title would say it twice. */
export const HeadedCharts = createContext<ReadonlySet<string>>(new Set());

const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5"]);

/**
 * The charts of a surface whose heading is already there: a heading text (`Text` of variant `h1` to `h5`) is the sibling
 * before the chart, or before a caption or a line of body text that sits between the two. Read from the document, so a
 * chart is drawn the same wherever the page puts it.
 */
export function headedCharts(surface: Surface): Set<string> {
  const headed = new Set<string>();
  const components = surface.components ?? {};
  for (const parent of Object.values(components)) {
    const kids = Array.isArray(parent.children) ? (parent.children as unknown[]) : [];
    kids.forEach((id, at) => {
      if (typeof id !== "string" || components[id]?.component !== "Chart") return;
      for (let before = at - 1; before >= 0; before--) {
        const sibling = components[String(kids[before])];
        if (sibling?.component !== "Text") break;
        if (HEADINGS.has(String(sibling.variant))) return void headed.add(id);
        if (sibling.variant !== "caption" && sibling.variant !== "body") break;
      }
    });
  }
  return headed;
}
