import { type Theme, type ThemeRequest, applyThemeRequest, defaultTheme } from "@surfaces-ui/tokens";

/** What an edit of a document's theme may name beside the built-in themes. */
export interface DocumentThemeOptions {
  /** The host's own themes (a brand's, say), which a `theme` edit may name as its `preset`. */
  themes?: readonly Theme[];
}

/**
 * A theme a deck or report is asked to take, checked: the request with its empty parts dropped, or why it is
 * refused. Tried against the default theme, since what matters is whether the request itself makes sense. A request
 * with nothing left in it is no theme at all: the document goes back to the look of the page around it. `themes`
 * are the host's own, which the request may name as its `preset` beside the built-in ones.
 *
 * What a theme only adjusts is not a refusal: an accent too faint for a background is kept as asked, drawn in a
 * colour that can be seen, and said in `adjusted` (against the default theme's backgrounds; where the document is
 * drawn, the theme says it against its own).
 */
export function checkedTheme(request: ThemeRequest | undefined, themes: readonly Theme[] = []): { theme?: ThemeRequest; problems: string[]; adjusted?: string[] } {
  const kept = Object.fromEntries(Object.entries(request ?? {}).filter(([, value]) => value !== undefined && value !== "" && value !== null)) as ThemeRequest;
  if (Object.keys(kept).length === 0) return { problems: [] };
  const asked = applyThemeRequest(kept, defaultTheme, { themes });
  const problems = asked.problems.filter((problem) => !asked.adjusted?.includes(problem));
  if (problems.length > 0) return { problems };
  return { theme: kept, problems: [], ...(asked.adjusted ? { adjusted: asked.adjusted } : {}) };
}
