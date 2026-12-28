import { analyticsCatalog, basicsCatalog, componentDocs, toElements } from "@surfaces-ui/spec";

/** True when the component holds others: it has no element, since layout is the page's own HTML. */
export const holdsOthers = (name: string): boolean => {
  const props = analyticsCatalog.components[name]!.props as Record<string, unknown>;
  return Object.hasOwn(props, "children") || Object.hasOwn(props, "child");
};

/**
 * One component as an elements page needs it: the library's own documentation of it (`componentDocs`: what it is, its
 * props, an example) and that example written as a tag by the library's own `toElements`, as the generated component
 * pages and the playground's HTML tab show it.
 */
export function elementDocs(name: string): string {
  const docs = componentDocs(analyticsCatalog, [name]);
  if (!Object.hasOwn(analyticsCatalog.components, name) || holdsOthers(name)) return docs;
  const example = analyticsCatalog.components[name]!.example as { id: string };
  let tag = "";
  try {
    tag = toElements([example as never], { root: String(example.id) });
  } catch {
    tag = "";
  }
  return tag ? `${docs}\nAs a tag:\n\`\`\`html\n${tag.trim()}\n\`\`\`` : docs;
}

/** A component's tag: `sf-` and its name in kebab case. */
export const tagOf = (name: string) => `sf-${name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}`;
const firstSentence = (text: string) => {
  const end = text.search(/\.(\s|$)/);
  return end === -1 ? text : text.slice(0, end + 1);
};

/** Every component with an element, one line each, in three groups: the index the skill and the index-only prompt share. */
export function elementIndex(): string {
  const names = Object.keys(analyticsCatalog.components).filter((name) => !holdsOthers(name));
  const basics = new Set(Object.keys(basicsCatalog.components));
  const groups: [string, string, string[]][] = [
    ["Data views", "Each runs a query and draws its answer. These are most of a data page.", names.filter((n) => !basics.has(n) && analyticsCatalog.components[n]!.query)],
    ["Text, furniture and inputs", "Words, page furniture and form controls. Your own HTML often does as well for plain text.", names.filter((n) => basics.has(n))],
    ["Other displays and controls", "Values you already have, filters, and views for particular jobs.", names.filter((n) => !basics.has(n) && !analyticsCatalog.components[n]!.query)],
  ];
  return groups.flatMap(([title, what, list]) => [`### ${title}`, "", what, "", ...list.map((n) => `- \`<${tagOf(n)}>\` ${n}: ${firstSentence(analyticsCatalog.components[n]!.description)}`), ""]).join("\n").trim();
}
export const elementNames = () => Object.keys(analyticsCatalog.components).filter((name) => !holdsOthers(name));
