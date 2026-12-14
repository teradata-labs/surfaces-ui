import type { DataRef } from "@surfaces-ui/components";

/** One table of a domain, by name. */
export interface DomainTable {
  table: string;
  catalog?: string;
  /** The schema, or the database on an engine that has no catalog above it. */
  schema?: string;
  /** One sentence: what a row is. */
  description?: string;
}

/**
 * A subject area: tables that belong together (sales with its orders, products and stores), with a name and a
 * sentence a person can choose by. A domain is names only, like every reference a message carries: attaching one
 * attaches its tables, and the agent reads their columns itself.
 */
export interface DataDomain {
  id: string;
  title: string;
  description?: string;
  /** The source its tables are in. */
  sourceId: string;
  tables: DomainTable[];
  /** Who looks after it, when the host knows. */
  owner?: string;
}

/** A domain's tables as references a message can carry. */
export const domainRefs = (domain: DataDomain, tables: DomainTable[] = domain.tables): DataRef[] =>
  tables.map((t) => ({ sourceId: domain.sourceId, kind: "table" as const, table: t.table, ...(t.catalog ? { catalog: t.catalog } : {}), ...(t.schema ? { schema: t.schema } : {}) }));

/** A table with the tables its foreign keys point at: all `domainsFromKeys` reads. */
export interface KeyedTable {
  name: string;
  description?: string;
  /** The tables this one's foreign keys reference. */
  references?: string[];
}

const words = (name: string) => {
  const spaced = name.replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/**
 * Subject areas read from a schema's foreign keys, for a source nobody has described in domains yet. A table that
 * references others and is referenced by none is where a subject starts (order lines, refunds); its domain is that
 * table with every table it reaches. Tables with no keys at all are gathered under "Other tables". A table two
 * subjects share (stores, products) is in both: a domain is a way in, not a partition.
 */
export function domainsFromKeys(sourceId: string, tables: KeyedTable[]): DataDomain[] {
  const byName = new Map(tables.map((t) => [t.name, t]));
  const referenced = new Set(tables.flatMap((t) => (t.references ?? []).filter((r) => r !== t.name && byName.has(r))));
  const starts = tables.filter((t) => (t.references ?? []).some((r) => byName.has(r)) && !referenced.has(t.name));
  const reach = (start: KeyedTable) => {
    const seen = new Set<string>();
    const walk = (t: KeyedTable) => {
      if (seen.has(t.name)) return;
      seen.add(t.name);
      for (const r of t.references ?? []) {
        const next = byName.get(r);
        if (next) walk(next);
      }
    };
    walk(start);
    return [...seen];
  };
  const asTable = (name: string): DomainTable => ({ table: name, ...(byName.get(name)?.description ? { description: byName.get(name)!.description } : {}) });
  const domains: DataDomain[] = starts.map((start) => ({ id: `${sourceId}/${start.name}`, title: words(start.name), ...(start.description ? { description: start.description } : {}), sourceId, tables: reach(start).map(asTable) }));
  const placed = new Set(domains.flatMap((d) => d.tables.map((t) => t.table)));
  const rest = tables.filter((t) => !placed.has(t.name));
  if (rest.length > 0) domains.push({ id: `${sourceId}/other`, title: domains.length > 0 ? "Other tables" : "All tables", description: "Tables with no keys to the rest.", sourceId, tables: rest.map((t) => asTable(t.name)) });
  return domains;
}
