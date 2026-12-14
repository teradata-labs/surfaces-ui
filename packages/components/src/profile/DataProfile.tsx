import { type DataSource, collect } from "@surfaces-ui/data";
import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { placePanel } from "../controls/placement.js";
import { Tooltip } from "../controls/Tooltip.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import type { DataMessages } from "../data/messages.js";
import { type FilterInit, messageOf } from "../data/useRowWindow.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { type ColumnSummary, type DistributionPart, type ProfileSummary, distributionQuery, fillBins, profileColumns, readDistribution, readSummary, summaryQuery } from "./profile.js";

export interface DataProfileProps extends DataMessages {
  sourceId: string;
  /** Any query: a table, or the SQL a person just ran. Every column of its result is profiled. */
  sql: string;
  filters?: FilterInit[];
  /** Profile only these columns, in this order. Leave out for all of them. */
  columns?: string[];
  /** About how many bins a number's range is cut into. Defaults to 12. */
  bins?: number;
  /** How many of a text column's most common values are shown. Defaults to 5. */
  top?: number;
  /** The most columns profiled; a wider result says how many were left out. Defaults to 40. */
  maxColumns?: number;
  /** Every view of one run shares this (see `QueryResult`). */
  notBefore?: string;
  /** The table's name for assistive technology. Defaults to "Column profile". */
  label?: string;
  /** One of a column's most common values was pressed: a host filters by it. With it the values are buttons. */
  onPickValue?(column: string, value: string | boolean): void;
  dataSource?: DataSource;
  className?: string;
}

type Distribution = { parts: DistributionPart[]; kind: "bins" | "time" | "values" } | { error: string } | "none";

interface Loaded {
  summary: ProfileSummary;
  /** Columns of the result that were not profiled, past `maxColumns`. */
  left: number;
}

const short = (value: number) => (Math.abs(value) >= 1e6 ? numberFormat({ notation: "compact", maximumFractionDigits: 1 }) : numberFormat({ maximumFractionDigits: Math.abs(value) < 10 ? 2 : 1 })).format(value);
const whole = (value: number) => numberFormat({ maximumFractionDigits: 0 }).format(value);

/**
 * What is in every column of a result, before anyone charts it or trusts it: how full each is, how many different
 * values it holds, its range, and how its values are spread (bins for a number, with its quartiles; buckets for a
 * time; the most common values for text). The engine works all of it out from aggregates, so it reads the same
 * over ten rows or ten billion, and the page never holds the rows.
 */
export function DataProfile(props: DataProfileProps) {
  const dataSource = useDataSource(props.dataSource);
  const { sourceId, sql, filters, bins = 12, top = 5, maxColumns = 40, notBefore } = props;
  const [loaded, setLoaded] = useState<Loaded | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [spread, setSpread] = useState<Record<string, Distribution>>({});
  const key = JSON.stringify([sourceId, sql, filters, props.columns, bins, top, maxColumns, notBefore], (_, v) => (typeof v === "bigint" ? `${v}n` : v));

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const live = () => !controller.signal.aborted;
    setLoaded(undefined);
    setError(undefined);
    setSpread({});
    (async () => {
      // The result's columns first: one row is enough to learn their names and types.
      const head = await collect(dataSource.execute({ sourceId, notBefore, query: { baseSql: sql, filters, page: { limit: 1 } } }, options));
      const all = profileColumns(head.table.schema.fields);
      const wanted = props.columns ? props.columns.flatMap((name) => all.filter((column) => column.name === name)) : all;
      const columns = wanted.slice(0, maxColumns);
      const answer = await collect(dataSource.execute({ sourceId, notBefore, query: summaryQuery(sql, columns, filters) }, options));
      if (!live()) return;
      const summary = readSummary(answer.table, columns);
      setLoaded({ summary, left: wanted.length - columns.length });
      // Then each column's distribution, a few at a time so a wide table does not open forty queries at once.
      const queue = [...summary.columns];
      const work = async () => {
        for (let column = queue.shift(); column && live(); column = queue.shift()) {
          const { name } = column;
          const planned = distributionQuery(sql, column, { filters, bins, top });
          if (!planned) {
            setSpread((now) => ({ ...now, [name]: "none" }));
            continue;
          }
          try {
            const result = await collect(dataSource.execute({ sourceId, notBefore, query: planned.query }, options));
            const read = readDistribution(result.table, column, planned.plan, short);
            const parts = planned.plan.kind === "bins" ? fillBins(read, planned.plan.width, short) : read;
            if (live()) setSpread((now) => ({ ...now, [name]: { parts, kind: planned.plan.kind } }));
          } catch (e) {
            if (live()) setSpread((now) => ({ ...now, [name]: { error: messageOf(e) } }));
          }
        }
      };
      await Promise.all([work(), work(), work()]);
    })().catch((e: unknown) => live() && setError(messageOf(e)));
    return () => controller.abort();
  }, [dataSource, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const className = ["sf-profile", "sf-container", props.className].filter(Boolean).join(" ");
  if (error !== undefined) {
    return (
      <div className={className}>
        <p className="sf-search-error" role="alert" data-error={error}>
          {props.errorMessage ?? error}
        </p>
      </div>
    );
  }
  if (!loaded) {
    return (
      <div className={className} aria-busy="true">
        <p className="sf-profile-note" role="status">
          {text("profile.loading")}
        </p>
      </div>
    );
  }
  const { summary, left } = loaded;
  if (summary.rows === 0) {
    return (
      <div className={className}>
        <p className="sf-profile-note">{props.emptyMessage ?? text("profile.empty")}</p>
      </div>
    );
  }
  return (
    <div className={className}>
      <p className="sf-profile-note">{text("profile.size", { rows: whole(summary.rows), columns: summary.columns.length })}</p>
      <table className="sf-profile-table" aria-label={props.label ?? text("profile.label")}>
        <thead>
          <tr>
            <th scope="col">{text("profile.column")}</th>
            <th scope="col">{text("profile.filled")}</th>
            <th scope="col" className="sf-profile-number">
              {text("profile.distinct")}
            </th>
            <th scope="col">{text("profile.range")}</th>
            <th scope="col">{text("profile.distribution")}</th>
          </tr>
        </thead>
        <tbody>
          {summary.columns.map((column) => (
            <ProfileRow key={column.name} column={column} rows={summary.rows} spread={spread[column.name]} top={top} onPickValue={props.onPickValue} />
          ))}
        </tbody>
      </table>
      {left > 0 && <p className="sf-profile-note">{text("profile.left", { count: left })}</p>}
    </div>
  );
}

function ProfileRow({ column, rows, spread, top, onPickValue }: { column: ColumnSummary; rows: number; spread: Distribution | undefined; top: number; onPickValue: DataProfileProps["onPickValue"] }) {
  const share = Math.round((column.filled / rows) * 100);
  // 100% only when nothing is missing: 99.6% filled is not "100%".
  const percent = share === 100 && column.filled < rows ? 99 : share === 0 && column.filled > 0 ? 1 : share;
  return (
    <tr>
      <th scope="row" className="sf-profile-name">
        <span className="sf-profile-column">{column.name}</span>
        <span className="sf-profile-type">{column.type}</span>
      </th>
      <td data-label={text("profile.filled")}>
        <Tooltip text={text("profile.filledOf", { filled: whole(column.filled), rows: whole(rows) })}>
          <span className="sf-meter" role="img" tabIndex={0} aria-label={text("profile.filledShare", { percent })}>
            <span style={{ inlineSize: `${percent}%` }} />
            <em>{percent}%</em>
          </span>
        </Tooltip>
      </td>
      <td className="sf-profile-number" data-label={text("profile.distinct")}>
        {column.distinct === undefined ? <span className="sf-object-muted">–</span> : whole(column.distinct)}
      </td>
      <td data-label={text("profile.range")}>
        <Range column={column} />
      </td>
      <td className="sf-profile-spread" data-label={text("profile.distribution")}>
        <Spread column={column} spread={spread} top={top} onPickValue={onPickValue} />
      </td>
    </tr>
  );
}

function Range({ column }: { column: ColumnSummary }) {
  if (column.filled === 0 || column.minText === undefined || column.maxText === undefined) return <span className="sf-object-muted">–</span>;
  const write = (value: number | undefined, fallback: string) => (column.kind === "number" && value !== undefined ? short(value) : fallback);
  const low = write(column.min, column.minText);
  const high = write(column.max, column.maxText);
  return (
    <span className="sf-profile-range">
      <span>{low === high ? low : `${low} – ${high}`}</span>
      {column.median !== undefined && low !== high && <span className="sf-profile-type">{text("profile.median", { value: short(column.median) })}</span>}
    </span>
  );
}

function Spread({ column, spread, top, onPickValue }: { column: ColumnSummary; spread: Distribution | undefined; top: number; onPickValue: DataProfileProps["onPickValue"] }) {
  if (column.filled === 0) return <span className="sf-object-muted">{text("profile.noValues")}</span>;
  if (spread === undefined) return <span className="sf-profile-wait" aria-hidden="true" />;
  if (spread === "none") return column.minText !== undefined && column.minText === column.maxText ? <span className="sf-object-muted">{text("profile.oneValue", { value: column.minText })}</span> : <span className="sf-object-muted">–</span>;
  if ("error" in spread) {
    return (
      <span className="sf-object-muted" title={spread.error}>
        {text("profile.unavailable")}
      </span>
    );
  }
  const most = Math.max(1, ...spread.parts.map((part) => part.count));
  if (spread.kind === "values") {
    const shown = spread.parts.slice(0, top);
    return (
      <span className="sf-top-values">
        {shown.map((part) => {
          const words = (
            <>
              <span style={{ inlineSize: `${Math.max(2, Math.round((part.count / most) * 100))}%` }} />
              <em>{part.label}</em>
              <b>{whole(part.count)}</b>
            </>
          );
          return onPickValue && part.value !== undefined ? (
            <button key={part.label} type="button" className="sf-top-value sf-profile-value" onClick={() => onPickValue(column.name, part.value!)}>
              {words}
            </button>
          ) : (
            <span key={part.label} className="sf-top-value sf-profile-value">
              {words}
            </span>
          );
        })}
      </span>
    );
  }
  return <Histogram column={column} parts={spread.parts} bins={spread.kind === "bins"} most={most} />;
}

/**
 * Bars over one scale, with a tooltip for the bar under the pointer (its range, rows and share) and for the quartile
 * band. The whole is one image read as a sentence; it takes focus, and Left and Right step through the bars with the
 * same tooltip, each step also said to assistive technology. Escape hides it.
 */
function Histogram({ column, parts, bins, most }: { column: ColumnSummary; parts: DistributionPart[]; bins: boolean; most: number }) {
  const [tip, setTip] = useState<{ words: string; at: () => DOMRect | undefined; bar?: number; spoken?: boolean }>();
  const box = useRef<HTMLSpanElement>(null);
  const bars = useRef<HTMLSpanElement>(null);
  const shown = useRef<HTMLSpanElement>(null);
  const peak = parts.reduce((best, part) => (part.count > best.count ? part : best), parts[0]!);
  const reading = text("profile.histogram", { peak: peak.label, from: parts[0]!.label, to: parts[parts.length - 1]!.label });
  const total = parts.reduce((sum, part) => sum + part.count, 0) || 1;
  const span = column.min !== undefined && column.max !== undefined ? column.max - column.min : 0;
  const at = (value: number) => `${Math.min(100, Math.max(0, ((value - column.min!) / span) * 100))}%`;
  const quartiles = bins && span > 0 && column.q1 !== undefined && column.q3 !== undefined && column.median !== undefined;

  const barTip = (index: number, spoken = false) => {
    const part = parts[index];
    if (!part) return;
    setTip({
      words: text("profile.bar", { label: part.label, count: whole(part.count), share: Math.round((part.count / total) * 100) }),
      at: () => bars.current?.children[index]?.getBoundingClientRect() ?? bars.current?.getBoundingClientRect(),
      bar: index,
      spoken,
    });
  };
  // The bar under the pointer is read from where it is across the bars, so an empty bin (no height) still has one.
  const onMove = (event: PointerEvent<HTMLSpanElement>) => {
    const area = event.currentTarget.getBoundingClientRect();
    if (area.width <= 0) return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const across = rtl ? area.right - event.clientX : event.clientX - area.left;
    barTip(Math.min(parts.length - 1, Math.max(0, Math.floor((across / area.width) * parts.length))));
  };
  const onKey = (event: KeyboardEvent<HTMLSpanElement>) => {
    const now = tip?.bar ?? -1;
    const to = event.key === "ArrowRight" ? now + 1 : event.key === "ArrowLeft" ? now - 1 : event.key === "Home" ? 0 : event.key === "End" ? parts.length - 1 : undefined;
    if (event.key === "Escape") return setTip(undefined);
    if (to === undefined) return;
    event.preventDefault();
    barTip(Math.min(parts.length - 1, Math.max(0, to)), true);
  };

  useLayoutEffect(() => {
    const element = shown.current;
    const trigger = tip?.at();
    if (!element || !trigger) return;
    const gap = Number.parseFloat(getComputedStyle(element).marginTop) || 0;
    const place = placePanel({
      trigger,
      panel: { width: element.offsetWidth, height: element.offsetHeight },
      viewport: { width: document.documentElement.clientWidth || window.innerWidth, height: document.documentElement.clientHeight || window.innerHeight },
      gap,
      align: "start",
    });
    element.style.left = `${place.left - gap}px`;
    element.style.top = `${place.top - gap}px`;
    element.dataset.side = place.side;
  }, [tip]);
  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(undefined);
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [tip]);

  return (
    <>
      <span
        ref={box}
        className="sf-profile-histogram"
        role="img"
        aria-label={reading}
        aria-description={text("profile.barKeys")}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setTip(undefined)}
        onPointerLeave={() => setTip(undefined)}
      >
        {quartiles && (
          <span
            className="sf-profile-box"
            onPointerMove={(event) => {
              const target = event.currentTarget;
              setTip({ words: text("profile.quartiles", { q1: short(column.q1!), median: short(column.median!), q3: short(column.q3!) }), at: () => target.getBoundingClientRect() });
            }}
          >
            <span className="sf-profile-box-middle" style={{ insetInlineStart: at(column.q1!), inlineSize: `calc(${at(column.q3!)} - ${at(column.q1!)})` }} />
            <span className="sf-profile-box-median" style={{ insetInlineStart: at(column.median!) }} />
          </span>
        )}
        <span ref={bars} className="sf-profile-bars" onPointerMove={onMove}>
          {parts.map((part, index) => (
            <span key={part.label} className="sf-profile-bar" data-active={tip?.bar === index || undefined} style={{ blockSize: part.count === 0 ? "0" : `${Math.max(4, Math.round((part.count / most) * 100))}%` }} />
          ))}
        </span>
      </span>
      {tip && (
        <span ref={shown} className="sf-tooltip" aria-hidden="true">
          {tip.words}
        </span>
      )}
      <span className="sf-visually-hidden" aria-live="polite">
        {tip?.spoken ? tip.words : ""}
      </span>
    </>
  );
}
