import { A2UI_VERSION, type PageDocument, toElements, toJsonRender, toMarkup } from "@surfaces-ui/spec";
import { markupOf } from "./componentCatalogs.js";

/** One surface written as JSX, as the A2UI an agent sends, or as a json-render spec: what every page here shows as code. */
export function surfaceCode(page: PageDocument, as: "react" | "a2ui" | "json-render" | "html"): string {
  if (as === "html") return `<!-- In a plain HTML page, after surfaces.defineElements({ … }). Guide: docs/html-elements.md -->\n${toElements(page.components)}`;
  if (as === "react") return `import { ${markupOf(String(page.components[0]?.component ?? ""))} as Ui } from "@surfaces-ui/spec/react";\n\nexport const View = () => (\n${toMarkup(page.components).replace(/^/gm, "  ")}\n);`;
  if (as === "a2ui") return JSON.stringify({ version: A2UI_VERSION, updateComponents: { surfaceId: "main", components: page.components } }, null, 2);
  return JSON.stringify(toJsonRender(page.components, { data: page.data }), null, 2);
}
