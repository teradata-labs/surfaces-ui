import type { PageDocument } from "@surfaces-ui/document";

/** What a saved surface is for. Matches `SurfaceKind` in `view.proto`. */
/** A conversation is never guessed from a page: it is a `ConversationDocument`, saved as one. Nor is a deck: it is a `DeckDocument`. */
export type SurfaceKindName = "chart" | "dashboard" | "form" | "dag" | "data-explorer" | "metadata-explorer" | "conversation" | "deck" | "other";

const DATA_VIEWS = new Set(["Chart", "Metric", "Stat", "Sparkline", "BulletGraph", "SmallMultiples", "GeoMap", "CohortGrid", "MetricTree", "DataGrid", "PivotTable", "QueryResult", "Table"]);
const ROWS = new Set(["Explorer", "DataGrid", "QueryResult", "SqlEditor", "SqlProposal", "PivotTable", "QueryPlan"]);
const METADATA = new Set(["ObjectBrowser", "FileBrowser", "ObjectDetail", "DataSearch", "RelationshipGraph", "ModelDiagram", "ContextBuilder", "AskData", "SourceList", "SemanticModelEditor"]);
const GRAPHS = new Set(["PipelineGraph", "PipelineView"]);
const INPUTS = new Set(["Form", "TextField", "NumberField", "ChoicePicker", "CheckBox", "DateTimeInput", "Slider"]);

/**
 * A guess at what a page is for, from what is on it. A person can always
 * choose otherwise; this only picks the starting value.
 */
export function surfaceKind(page: Pick<PageDocument, "components">): SurfaceKindName {
  const names = page.components.map((c) => c.component);
  const count = (set: Set<string>) => names.filter((n) => set.has(n)).length;
  // A report is a dashboard whatever else is on the page.
  if (names.includes("ReportBuilder")) return "dashboard";
  if (count(GRAPHS) > 0) return "dag";
  if (names.includes("Form") || (count(INPUTS) > 0 && count(DATA_VIEWS) === 0)) return "form";
  if (count(METADATA) > 0 && count(DATA_VIEWS) <= 1) return "metadata-explorer";
  if (count(DATA_VIEWS) >= 3) return "dashboard";
  if (count(ROWS) > 0) return "data-explorer";
  if (names.filter((n) => n === "Chart").length === 1 && count(DATA_VIEWS) <= 2) return "chart";
  if (count(DATA_VIEWS) >= 2) return "dashboard";
  return "other";
}
