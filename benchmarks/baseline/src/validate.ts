import { type Catalog, type Surfaces, type SurfaceMessage, analyticsCatalog, applyMessage, pagesCatalog, siteCatalog, unheardEvents } from "@surfaces-ui/spec";
import type { EvalDef } from "./evals.ts";

export const catalogFor = (kind: EvalDef["catalog"]): Catalog => (kind === "site" ? (process.env.BENCH_SITE_CATALOG === "pages" ? pagesCatalog : siteCatalog) : analyticsCatalog) // BENCH_SITE_CATALOG=pages: the landing page is written with the site and analytics catalogs together;

export interface Slip {
  /** Index of the message in the reply. */
  message: number;
  path: string;
  text: string;
  /** `message` means the whole message was refused; `component` means one component was reported and the rest stood. */
  scope: "message" | "component" | "apply";
}

export interface SurfaceResult {
  surfaces: Surfaces;
  slips: Slip[];
  /** Messages the package accepted and applied. */
  applied: number;
  /** A surface with a `root` component exists. */
  hasRoot: boolean;
  /** Whether the reply, taken as a whole, is valid: no slips and a root. */
  valid: boolean;
}

const COMPONENT_PATH = /^\/(updateComponents|createSurface)\/components\//;

/**
 * Checks each message with the package's own validator, then applies it with the package's own reducer. A message with
 * problems outside its components is not applied; one whose only problems are in single components is applied (as the
 * renderer would) and those components are reported. Every problem is recorded as a slip and none is repaired.
 */
export function validateReply(kind: EvalDef["catalog"], messages: unknown[], start: Surfaces = {}): SurfaceResult {
  const catalog = catalogFor(kind);
  let surfaces = start;
  const slips: Slip[] = [];
  let applied = 0;
  messages.forEach((message, index) => {
    const issues = catalog.validateMessage(message);
    for (const issue of issues) slips.push({ message: index, path: issue.path, text: issue.message.slice(0, 240), scope: COMPONENT_PATH.test(issue.path) ? "component" : "message" });
    if (issues.some((issue) => !COMPONENT_PATH.test(issue.path))) return;
    try {
      surfaces = applyMessage(surfaces, message as SurfaceMessage);
      applied++;
    } catch (error) {
      slips.push({ message: index, path: "/", text: (error instanceof Error ? error.message : String(error)).slice(0, 240), scope: "apply" });
    }
  });
  // Every page of this benchmark is drawn with no agent behind it: a control that only sends an event does nothing there.
  for (const surface of Object.values(surfaces))
    for (const issue of unheardEvents(Object.values(surface.components) as Parameters<typeof unheardEvents>[0]))
      slips.push({ message: -1, path: issue.path, text: issue.message.slice(0, 400), scope: "component" });
  const hasRoot = Object.values(surfaces).some((s) => Object.hasOwn(s.components, "root"));
  if (!hasRoot && messages.length > 0) slips.push({ message: -1, path: "/", text: "No component has the id root.", scope: "apply" });
  return { surfaces, slips, applied, hasRoot, valid: slips.length === 0 && hasRoot };
}
