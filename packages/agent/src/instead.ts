/** A problem with an A2UI message, as a catalog's `validateMessage` gives it. */
export interface SurfaceIssue {
  path: string;
  message: string;
  /** A component the catalog accepts, to draw in place of the one refused. */
  instead?: Record<string, unknown>;
}

/**
 * The message with each refused component replaced by the one its issue gives to draw instead, so one small thing that
 * is wrong (an icon's name) does not cost everything sent with it. Undefined when any problem has none: a message is
 * refused whole, as ever, unless all that is wrong with it can be left out. The message given is not changed.
 */
export function withInstead<M>(message: M, issues: readonly SurfaceIssue[]): M | undefined {
  if (issues.length === 0) return message;
  const copy = structuredClone(message) as Record<string, { components?: unknown[] }>;
  for (const { path, instead } of issues) {
    const at = /^\/(createSurface|updateComponents)\/components\/(\d+)\//.exec(path);
    const components = at ? copy[at[1]!]?.components : undefined;
    if (!instead || !components || !components[Number(at![2])]) return undefined;
    components[Number(at![2])] = instead;
  }
  return copy as M;
}

/** What an agent is told of a problem: where and what, without the component drawn instead. */
export const issueText = ({ path, message }: SurfaceIssue) => ({ path, message });
