import { type DataSource, collect } from "@surfaces-ui/data";
import { type CSSProperties, useState } from "react";
import { AGGREGATE_FUNCTIONS, type ChartAggregate } from "../chart/Chart.js";
import type { OnContext } from "../controls/context.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import { numericValue } from "../data/format.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import type { FilterInit } from "../data/useRowWindow.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { MetricChange, type MetricProps, formatMetric } from "../metric/Metric.js";
import { queryKey, useQueryState } from "../profile/useQueryState.js";

/** One number of a metric tree, and the numbers it breaks into. */
export interface MetricTreeNode {
  /** A name for this node that stays the same between draws. Defaults to its place in the tree ("0.1"). */
  id?: string;
  label: string;
  /** Column to summarise. Optional only for `count`, which then counts rows. */
  column?: string;
  aggregate: ChartAggregate;
  /** For `percentile`: a fraction from 0 to 1. Defaults to 0.9. */
  percentile?: number;
  /** Rows this node is narrowed to, on top of the tree's own `filters`: one region, one channel. */
  filters?: FilterInit[];
  format?: MetricProps["format"];
  currency?: string;
  /** Which way is good for this number, to back the words of its change with a tone. */
  better?: "up" | "down";
  /** A few words on how this number comes from the ones under it: "Orders × average order value". */
  note?: string;
  children?: MetricTreeNode[];
}

export interface MetricTreeProps extends DataMessages {
  sourceId: string;
  /** The base SQL every number is worked out over. */
  sql: string;
  /** The headline number, with the numbers that drive it beneath. */
  root: MetricTreeNode;
  filters?: FilterInit[];
  /** The same numbers over other rows, to compare with: each node then says how far it moved. */
  compare?: { filters: FilterInit[]; label: string };
  /**
   * Says the numbers under a node are parts that add up to it (revenue by region), so each is also written as a
   * share of the one above, with a bar. Leave out for numbers that multiply or divide.
   */
  additive?: boolean;
  /** How many levels start open. Defaults to 2: the headline and what is directly under it. */
  openDepth?: number;
  notBefore?: string;
  /** What the tree shows, for assistive technology. Defaults to the headline's label. */
  label?: string;
  onNodeClick?(node: { id: string; label: string; value: number | null }): void;
  /** Told what a person opened, closed and chose (`node.opened`, `node.closed`, `node.selected`). */
  onContext?: OnContext;
  dataSource?: DataSource;
  className?: string;
}

/** A node with its place in the tree. */
export interface PlacedNode {
  id: string;
  depth: number;
  parent: string | undefined;
  node: MetricTreeNode;
}

/** Every node of a tree, the headline first, each with an id and its depth. More than `limit` nodes are left out. */
export function placeNodes(root: MetricTreeNode, limit = 60): PlacedNode[] {
  const placed: PlacedNode[] = [];
  const walk = (node: MetricTreeNode, path: string, depth: number, parent: string | undefined) => {
    if (placed.length >= limit) return;
    const id = node.id ?? path;
    placed.push({ id, depth, parent, node });
    (node.children ?? []).forEach((child, index) => walk(child, `${path}.${index}`, depth + 1, id));
  };
  walk(root, "0", 0, undefined);
  return placed;
}

/**
 * The queries a tree needs: nodes that read the same rows share one, each as an aggregate of its own. A tree whose
 * nodes differ only in what they summarise is one query however many nodes it has.
 */
export function treeQueries(placed: PlacedNode[], filters: FilterInit[] | undefined): { filters: FilterInit[]; nodes: { id: string; alias: string; node: MetricTreeNode }[] }[] {
  const groups = new Map<string, { filters: FilterInit[]; nodes: { id: string; alias: string; node: MetricTreeNode }[] }>();
  placed.forEach(({ id, node }, index) => {
    const over = [...(filters ?? []), ...(node.filters ?? [])];
    const key = queryKey(over);
    const group = groups.get(key) ?? { filters: over, nodes: [] };
    group.nodes.push({ id, alias: `m${index}`, node });
    groups.set(key, group);
  });
  return [...groups.values()];
}

/**
 * A headline number broken into the numbers that drive it, each worked out by the engine and each saying how far it
 * moved: revenue into orders and order value, or into its regions. A nested list a person opens and closes; where the
 * parts add up (`additive`) each also says its share of the one above.
 */
export function MetricTree(props: MetricTreeProps) {
  const { sourceId, sql, root, filters, compare, additive, openDepth = 2, notBefore, onNodeClick, onContext } = props;
  const dataSource = useDataSource(props.dataSource);
  const placed = placeNodes(root);
  const state = useQueryState(queryKey(sourceId, sql, root, filters, compare?.filters, notBefore), async (signal) => {
    const measure = async (over: FilterInit[] | undefined) => {
      const values = new Map<string, number | null>();
      await Promise.all(
        treeQueries(placed, over).map(async (group) => {
          const result = await collect(
            dataSource.execute(
              {
                sourceId,
                notBefore,
                query: {
                  baseSql: sql,
                  filters: group.filters,
                  aggregates: group.nodes.map(({ alias, node }) => ({ function: AGGREGATE_FUNCTIONS[node.aggregate], column: node.column ?? "", alias, percentile: node.aggregate === "percentile" ? (node.percentile ?? 0.9) : 0 })),
                },
              },
              { signal },
            ),
          );
          for (const { id, alias } of group.nodes) {
            const field = result.table.schema.fields.find((f) => f.name === alias);
            values.set(id, field ? numericValue(result.table.getChild(alias)?.get(0), field.type) : null);
          }
        }),
      );
      return values;
    };
    // The numbers never wait on their comparison, and a comparison that fails leaves them standing.
    const [values, previous] = await Promise.all([measure(filters), compare ? measure(compare.filters).catch(() => undefined) : undefined]);
    return { values, previous };
  });

  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (id: string, depth: number) => toggled[id] ?? depth + 1 < openDepth;
  const percent = numberFormat({ style: "percent", maximumFractionDigits: 0 });

  const draw = (node: MetricTreeNode, path: string, depth: number, above: { label: string; value: number | null | undefined } | undefined) => {
    const id = node.id ?? path;
    if (!placed.some((one) => one.id === id)) return null;
    const value = state.value?.values.get(id);
    const previous = state.value?.previous?.get(id);
    const write = (n: number) => formatMetric(n, node.format, node.currency);
    const children = node.children ?? [];
    const open = isOpen(id, depth);
    const share = additive && above && typeof value === "number" && typeof above.value === "number" && above.value !== 0 ? value / above.value : undefined;
    const shown = value === undefined ? text("metric.loading") : value === null ? (props.emptyMessage ?? text("metric.none")) : write(value);
    return (
      <li key={id} className="sf-metric-tree-item" data-depth={depth}>
        <div className="sf-metric-tree-node" data-headline={depth === 0 || undefined}>
          <span className="sf-metric-tree-label">{node.label}</span>
          {onNodeClick ? (
            <button
              type="button"
              className="sf-metric-tree-value sf-metric-tree-pick"
              aria-label={text("metricTree.pick", { label: node.label, value: shown })}
              onClick={() => {
                onNodeClick({ id, label: node.label, value: value ?? null });
                onContext?.({ kind: "node.selected", summary: text("metricTree.picked", { label: node.label, value: shown }), subject: { id, label: node.label } });
              }}
            >
              {shown}
            </button>
          ) : (
            <span className="sf-metric-tree-value">{shown}</span>
          )}
          {compare && typeof value === "number" && previous !== undefined && <MetricChange value={value} previous={previous} compare={{ ...compare, better: node.better }} format={node.format} write={write} />}
          {share !== undefined && above && (
            <span className="sf-metric-tree-share">
              <span className="sf-metric-tree-bar" aria-hidden="true" style={{ "--sf-metric-tree-share": `${Math.max(0, Math.min(1, share)) * 100}%` } as CSSProperties} />
              {text("metricTree.share", { share: percent.format(share), parent: above.label })}
            </span>
          )}
          {node.note && <span className="sf-metric-tree-note">{node.note}</span>}
          {children.length > 0 && (
            <button
              type="button"
              className="sf-metric-tree-toggle"
              aria-expanded={open}
              onClick={() => {
                setToggled((now) => ({ ...now, [id]: !open }));
                onContext?.({ kind: open ? "node.closed" : "node.opened", summary: text(open ? "metricTree.closed" : "metricTree.opened", { label: node.label }), subject: { id, label: node.label } });
              }}
            >
              <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="currentColor" data-open={open || undefined}>
                <path d="M4 2l5 4-5 4z" />
              </svg>
              {text(open ? "metricTree.hide" : "metricTree.show", { count: children.length, label: node.label })}
            </button>
          )}
        </div>
        {children.length > 0 && open && <ul className="sf-metric-tree-list">{children.map((child, index) => draw(child, `${path}.${index}`, depth + 1, { label: node.label, value }))}</ul>}
      </li>
    );
  };

  return (
    <div className={["sf-metric-tree", props.className].filter(Boolean).join(" ")} role="group" aria-label={props.label ?? root.label} aria-busy={state.loading}>
      {state.error ? (
        <p className="sf-box-message" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </p>
      ) : (
        <ul className="sf-metric-tree-list" data-root>
          {draw(root, "0", 0, undefined)}
        </ul>
      )}
    </div>
  );
}
