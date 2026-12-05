/**
 * The places in a `formatString` template: each `${...}` with what is inside it, and the text between. One pass, not a
 * regular expression, so a template made to be slow (many "${" and no "}") costs no more than its length: once no "}"
 * is left, nothing later can close, and the rest is text. Inside is everything up to the first "}", as before.
 */
export function templateParts(template: string): ({ text: string } | { inner: string })[] {
  const parts: ({ text: string } | { inner: string })[] = [];
  let from = 0;
  for (;;) {
    const open = template.indexOf("${", from);
    const close = open < 0 ? -1 : template.indexOf("}", open + 2);
    if (close < 0) {
      if (from < template.length) parts.push({ text: template.slice(from) });
      return parts;
    }
    if (open > from) parts.push({ text: template.slice(from, open) });
    parts.push({ inner: template.slice(open + 2, close) });
    from = close + 1;
  }
}

/** The path in a place's inside: what comes before its first bar. What follows the bar stands in for a missing value. */
export function splitPlace(inner: string): { path: string; fallback: string } {
  const bar = inner.indexOf("|");
  return bar === -1 ? { path: inner, fallback: "" } : { path: inner.slice(0, bar), fallback: inner.slice(bar + 1).trim() };
}
