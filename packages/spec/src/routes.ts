/**
 * Routes: "/", "/pricing", "/orders/[id]". One set of rules for every host that serves pages on routes: an app
 * document (`app.ts`), `mountApp`, `AppView` and `@surfaces-ui/next`.
 */

/** One part of a route: a fixed name, or a value named in brackets. */
export type RouteSegment = { kind: "fixed"; name: string } | { kind: "value"; name: string };

const FIXED = /^[A-Za-z0-9._~!$&'()*+,;=:@%-]+$/;
const VALUE = /^\[([A-Za-z_][A-Za-z0-9_]*)\]$/;

/** The segments of a route, or what is wrong with it. */
export function parseRoute(route: string): { segments: RouteSegment[] } | { problem: string } {
  if (typeof route !== "string" || !route.startsWith("/")) return { problem: `A route is a path that starts with "/", not "${String(route)}".` };
  if (route !== "/" && route.endsWith("/")) return { problem: `Write "${route}" without the "/" at the end.` };
  const parts = route === "/" ? [] : route.slice(1).split("/");
  const segments: RouteSegment[] = [];
  const names = new Set<string>();
  for (const part of parts) {
    const value = VALUE.exec(part);
    if (value) {
      const name = value[1]!;
      if (names.has(name)) return { problem: `"${route}" names [${name}] twice.` };
      names.add(name);
      segments.push({ kind: "value", name });
    } else if (part.startsWith("[")) {
      return { problem: `"${part}" in "${route}" is not a value Surfaces can fill: write one name in brackets, such as [slug]. Catch-all segments ([...path]) are not supported.` };
    } else if (!part || part === "." || part === ".." || !FIXED.test(part)) {
      return { problem: `"${part}" in "${route}" is not a path segment.` };
    } else {
      segments.push({ kind: "fixed", name: part });
    }
  }
  return { segments };
}

/** The names a route takes values for, in order: ["slug"] for "/essays/[slug]". */
export function routeValueNames(route: string): string[] {
  const parsed = parseRoute(route);
  return "segments" in parsed ? parsed.segments.filter((s) => s.kind === "value").map((s) => s.name) : [];
}

export interface RouteProblem {
  route: string;
  message: string;
}

/**
 * What is wrong with a list of routes: a route that is not a path, two entries on one route, or two routes that
 * would answer the same address ("/[a]" and "/[b]"). A fixed route always wins over one with a value, so
 * "/essays/new" beside "/essays/[slug]" is fine.
 */
export function routeProblems(entries: readonly { route: string }[]): RouteProblem[] {
  const problems: RouteProblem[] = [];
  const shapes = new Map<string, string>();
  for (const { route } of entries) {
    const parsed = parseRoute(route);
    if ("problem" in parsed) {
      problems.push({ route, message: parsed.problem });
      continue;
    }
    const shape = parsed.segments.map((s) => (s.kind === "fixed" ? s.name : "[]")).join("/");
    const before = shapes.get(shape);
    if (before === route) problems.push({ route, message: `Two pages are on "${route}".` });
    else if (before) problems.push({ route, message: `"${route}" and "${before}" answer the same addresses. Give one of them a fixed segment.` });
    else shapes.set(shape, route);
  }
  return problems;
}

/** An entry found for an address, with the values its route took from it. */
export interface RouteMatch<T extends { route: string }> {
  entry: T;
  values: Record<string, string>;
}

/** The segments of an address: "/orders/A-1" → ["orders", "A-1"], decoded. Undefined when one cannot be decoded. */
export function pathSegments(path: string): string[] | undefined {
  const bare = path.split(/[?#]/)[0] ?? "";
  const parts = bare.split("/").filter(Boolean);
  try {
    return parts.map((part) => decodeURIComponent(part));
  } catch {
    return undefined;
  }
}

/**
 * The entry for an address, given as its segments, decoded (`["essays", "first-post"]`; none for the home page).
 * A route whose segments are all fixed wins over one that takes values, segment by segment from the left, as in
 * Next.js.
 */
export function findRoute<T extends { route: string }>(entries: readonly T[], parts: readonly string[]): RouteMatch<T> | undefined {
  let best: { match: RouteMatch<T>; rank: string } | undefined;
  for (const entry of entries) {
    const parsed = parseRoute(entry.route);
    if ("problem" in parsed || parsed.segments.length !== parts.length) continue;
    const values: Record<string, string> = {};
    let fits = true;
    for (const [i, segment] of parsed.segments.entries()) {
      const part = parts[i]!;
      if (segment.kind === "fixed") fits = segment.name === part;
      else if (part) values[segment.name] = part;
      else fits = false;
      if (!fits) break;
    }
    if (!fits) continue;
    // "0" for a fixed segment sorts before "1" for a value: the more fixed segments to the left, the better.
    const rank = parsed.segments.map((s) => (s.kind === "fixed" ? "0" : "1")).join("");
    if (!best || rank < best.rank) best = { match: { entry, values }, rank };
  }
  return best?.match;
}

/** The address of a route with its values filled in: "/essays/first-post". Values are encoded. */
export function routePath(route: string, values: Record<string, string> = {}): string {
  const parsed = parseRoute(route);
  if ("problem" in parsed) throw new Error(parsed.problem);
  const parts = parsed.segments.map((segment) => {
    if (segment.kind === "fixed") return segment.name;
    const value = values[segment.name];
    if (!value) throw new Error(`"${route}" needs a value for [${segment.name}].`);
    return encodeURIComponent(value);
  });
  return `/${parts.join("/")}`;
}
