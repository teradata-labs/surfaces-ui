import { ICON_STROKE, type IconDrawing, type IconName } from "@surfaces-ui/icons";
import { type PageDocument, analyticsCatalog } from "@surfaces-ui/spec";
import { surfaceCode } from "./surfaceCode.js";

/** A name as words: `left-join` is "Left join". */
export const iconWords = (name: string) => name.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());

/** What the icon's drawing is exported as: `left-join` is `leftJoinIcon`. */
export const iconExport = (name: string) => `${name.replace(/-(.)/g, (_, c: string) => c.toUpperCase())}Icon`;

/** The icon as a page of one component, which the surface forms are written from. */
export const iconPage = (name: IconName): PageDocument => ({
  id: "icon",
  title: iconWords(name),
  catalogId: analyticsCatalog.id,
  components: [{ id: "root", component: "Icon", name, size: 20, label: iconWords(name) }],
});

export const ICON_FORMS = [
  { id: "react", label: "React" },
  { id: "a2ui", label: "A2UI" },
  { id: "json-render", label: "json-render" },
  { id: "jsx", label: "JSX" },
  { id: "svg", label: "SVG" },
] as const;
export type IconForm = (typeof ICON_FORMS)[number]["id"];

export interface IconSnippet {
  about: string;
  language: string;
  code: string;
}

const attributes = (all: Record<string, unknown>) => Object.entries(all).map(([key, value]) => ` ${key}="${value}"`).join("");

/** The drawing as a file of its own, at the set's weight. It takes the text's color where it is put in a page. */
export function iconSvg({ nodes }: IconDrawing, size = 24): string {
  const frame = { xmlns: "http://www.w3.org/2000/svg", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": ICON_STROKE, "stroke-linecap": "round", "stroke-linejoin": "round" };
  return `<svg${attributes(frame)}>\n${nodes.map(([tag, own]) => `  <${tag}${attributes(own)} />`).join("\n")}\n</svg>`;
}

/** The code for one icon in one form. React has two: importing the one drawing, and choosing it by name. */
export function iconCode(drawing: IconDrawing, form: IconForm): IconSnippet[] {
  const name = drawing.name as IconName;
  const label = iconWords(name);
  switch (form) {
    case "react":
      return [
        { about: "Import the one icon. Only its drawing is loaded.", language: "tsx", code: `import { Icon, ${iconExport(name)} } from "@surfaces-ui/icons";\n\n<Icon icon={${iconExport(name)}} size={20} label="${label}" />` },
        { about: "By name, for a name known only as the app runs. Every drawing is loaded.", language: "tsx", code: `import { Icon } from "@surfaces-ui/icons";\nimport { ICONS } from "@surfaces-ui/icons/all";\n\n<Icon icon={ICONS["${name}"]} size={20} label="${label}" />` },
      ];
    case "a2ui":
      return [{ about: "The message an agent sends to draw it.", language: "json", code: surfaceCode(iconPage(name), "a2ui") }];
    case "json-render":
      return [{ about: "A json-render spec that converts to the same component.", language: "json", code: surfaceCode(iconPage(name), "json-render") }];
    case "jsx":
      return [{ about: "JSX markup, checked against the catalog as an agent's surface is.", language: "tsx", code: surfaceCode(iconPage(name), "react") }];
    case "svg":
      return [{ about: "The drawing itself, in the text's color.", language: "html", code: iconSvg(drawing) }];
  }
}
