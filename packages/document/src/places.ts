export const isRef = (value: unknown): boolean => value !== null && typeof value === "object" && ("@path" in value || "@call" in value);

/** Every string at a path into a value, `*` standing for each entry of a list or record, with where it was found. */
export function stringsAt(value: unknown, segments: string[], at: string): { name: string; at: string }[] {
  if (segments.length === 0) return typeof value === "string" ? [{ name: value, at }] : [];
  if (value === null || typeof value !== "object" || isRef(value)) return [];
  const [head, ...rest] = segments as [string, ...string[]];
  if (head !== "*") return Object.hasOwn(value, head) ? stringsAt((value as Record<string, unknown>)[head], rest, `${at}/${head}`) : [];
  const entries: [string | number, unknown][] = Array.isArray(value) ? value.map((item, i) => [i, item]) : Object.entries(value);
  return entries.flatMap(([key, inner]) => stringsAt(inner, rest, `${at}/${key}`));
}
