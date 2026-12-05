import { type PageDocument, type RouteMatch, findRoute, parseRoute, routePath, routeProblems, routeValueNames } from "@surfaces-ui/spec";
import type { ThemeRequest } from "@surfaces-ui/tokens";

/** What a route says about itself to search engines and link previews. */
export interface SiteMeta {
  title?: string;
  description?: string;
  /** An image for link previews: a name the app's `resolveImage` turns into an address, or an http(s) address. */
  image?: string;
}

/** One page of a site and the route it is served on. */
export interface SiteRoute {
  /** A path: "/", "/pricing", "/essays/[slug]". A segment in brackets takes a value from the app. */
  route: string;
  page: PageDocument;
  meta?: SiteMeta;
}

/**
 * The pages of a site, each on its route. This is the part of the planned site document (`docs/plans/sites.md`,
 * step 4) that a Next.js app needs to serve pages, so that document will be accepted here as it is.
 */
export interface SiteRoutes {
  title?: string;
  /** The look of every page, unless a page asks for its own. */
  theme?: ThemeRequest;
  pages: SiteRoute[];
}

export { type RouteSegment, parseRoute, routePath, routeValueNames } from "@surfaces-ui/spec";

export interface SiteProblem {
  route: string;
  message: string;
}

/**
 * What is wrong with a site's routes: a route that is not a path, two pages on one route, a route with no page, or
 * two routes that would answer the same address ("/[a]" and "/[b]"). The rules are `routeProblems` in
 * `@surfaces-ui/spec`, shared with app documents.
 */
export function siteProblems(site: SiteRoutes): SiteProblem[] {
  const pages = site.pages ?? [];
  const missing = pages.filter(({ route, page }) => "segments" in parseRoute(route) && (!page || !Array.isArray(page.components))).map(({ route }) => ({ route, message: `"${route}" has no page.` }));
  return [...routeProblems(pages), ...missing];
}

/** A page found for an address, with the values its route took from it. */
export type MatchedRoute = RouteMatch<SiteRoute>;

/**
 * The page for an address, given as Next.js gives a catch-all route's segments (`["essays", "first-post"]`; none
 * for the home page). A route whose segments are all fixed wins over one that takes values, segment by segment
 * from the left, as in Next.js.
 */
export function matchRoute(site: SiteRoutes, segments: readonly string[] | string | undefined): MatchedRoute | undefined {
  const parts = segments === undefined ? [] : typeof segments === "string" ? [segments] : [...segments];
  const decoded: string[] = [];
  for (const part of parts) {
    try {
      decoded.push(decodeURIComponent(part));
    } catch {
      return undefined;
    }
  }
  return findRoute(site.pages ?? [], decoded);
}

/**
 * Where a route's values come from, by route: a list of values when it takes one ("/essays/[slug]" →
 * `["first-post", "second-post"]`), or of objects when it takes several. From files, a CMS or a database; the app
 * decides, and Surfaces only asks.
 */
export type RouteValues = Record<string, () => Iterable<string | Record<string, string>> | Promise<Iterable<string | Record<string, string>>>>;

export interface SiteParamsOptions {
  /** The name of the catch-all segment in the app's folder, `app/[[...route]]`. Default "route". */
  param?: string;
}

/**
 * Every address of a site as Next.js's `generateStaticParams` wants it for an optional catch-all route,
 * `app/[[...route]]/page.tsx`: `[{ route: [] }, { route: ["pricing"] }, { route: ["essays", "first-post"] }]`.
 * A route that takes values with none given is an error, so a static export never leaves a page out quietly.
 */
export async function siteParams(site: SiteRoutes, values: RouteValues = {}, options: SiteParamsOptions = {}): Promise<Record<string, string[]>[]> {
  const param = options.param ?? "route";
  const problems = siteProblems(site);
  if (problems.length) throw new Error(`The site's routes have problems: ${problems.map((p) => p.message).join(" ")}`);
  const unknown = Object.keys(values).filter((route) => !site.pages.some((p) => p.route === route));
  if (unknown.length) throw new Error(`Values are given for routes the site does not have: ${unknown.join(", ")}.`);
  const params: Record<string, string[]>[] = [];
  for (const { route } of site.pages) {
    const names = routeValueNames(route);
    if (!names.length) {
      params.push({ [param]: route === "/" ? [] : route.slice(1).split("/") });
      continue;
    }
    const source = values[route];
    if (!source) throw new Error(`"${route}" takes ${names.map((n) => `[${n}]`).join(" and ")}: pass its values to siteParams, as { "${route}": () => [...] }.`);
    for (const given of await source()) {
      const filled = typeof given === "string" ? (names.length === 1 ? { [names[0]!]: given } : undefined) : given;
      if (!filled) throw new Error(`"${route}" takes ${names.length} values, so give each as an object, such as { ${names.map((n) => `${n}: "…"`).join(", ")} }.`);
      // Next.js hands the segments back decoded, so they are given decoded.
      params.push({ [param]: routePath(route, filled).slice(1).split("/").map(decodeURIComponent) });
    }
  }
  return params;
}
