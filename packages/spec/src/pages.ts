import { extendCatalog } from "@surfaces-ui/document";
import { analyticsCatalog } from "./analytics.js";
import { SITE_COMPONENT_NAMES, siteComponents } from "./site.js";

/**
 * The pages catalog: the analytics catalog and the site catalog in one, for a page that reads like a site and
 * shows live data (a landing page with a chart over a query, a report that opens with a hero). A surface names one
 * catalog, so this is how the two are mixed. Its whole prompt would be the longest of any; write it with
 * `landingPageComponents` (or a list of your own) in full and the rest by one line, for an agent that has the
 * `component_docs` tool to read them with.
 */
export const pagesCatalog = extendCatalog(analyticsCatalog, {
  id: "urn:surfaces:catalog:pages:v1",
  title: "Surfaces pages",
  description: "Pages for people to read that also show data: everything in the site catalog (heroes, sections, cards, footers, callouts) and everything in the analytics catalog (charts, figures and tables over a query).",
  components: Object.fromEntries(Object.entries(siteComponents).filter(([name]) => !Object.hasOwn(analyticsCatalog.components, name))),
});

/**
 * What a landing page or a designed report is written with, in full in the prompt: the site's components, layout
 * and text, and the data views a page for readers uses. Every other component of the pages catalog is listed by
 * one line.
 */
export const landingPageComponents: string[] = [
  ...new Set([
    "Text", "Row", "Column", "Grid", "Card", "Masthead", "SectionHead", "Figure", "Callout", "Divider", "Markdown", "Image", "Link", "Button",
    ...SITE_COMPONENT_NAMES,
    "Stat", "Table", "Metric", "Chart", "Sparkline", "DataGrid", "FilterSelect",
  ]),
].filter((name) => Object.hasOwn(pagesCatalog.components, name));
