import { create } from "@bufbuild/protobuf";
import { type DataSource, QueryError, encodeTable } from "@surfaces-ui/data";
import {
  type Aggregate,
  AggregateFunction,
  CancelRequestSchema,
  CancelResponseSchema,
  CountRequestSchema,
  CountResponseSchema,
  DescribeTableRequestSchema,
  DescribeTableResponseSchema,
  ExecuteRequestSchema,
  ExecuteResponseSchema,
  type Filter,
  FilterOperator,
  ListCatalogsResponseSchema,
  ListSchemasRequestSchema,
  ListSchemasResponseSchema,
  ListSnapshotsResponseSchema,
  ListSourcesResponseSchema,
  ListTablesRequestSchema,
  ListTablesResponseSchema,
  NoticeSeverity,
  NullOrder,
  RewriteMode,
  SortDirection,
  TableKind,
  TestSourceResponseSchema,
  type Value,
  type ViewQuery,
} from "@surfaces-ui/proto";
import { type DataType, DateDay, Float64, Int32, Table, Utf8, vectorFromArray } from "apache-arrow";

export interface RestDataSourceOptions {
  /** Where the stock API lives, e.g. "https://stock.example.com". */
  baseUrl: string;
  /** Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** The id of the one source this API is. Defaults to "stock". */
  sourceId?: string;
}

type FieldType = "integer" | "number" | "string" | "date";
interface ApiField {
  name: string;
  type: FieldType;
  nullable: boolean;
}
type ApiValue = string | number | null;
interface Where {
  field: string;
  op: string;
  value?: ApiValue | ApiValue[];
}
interface Items {
  items: Record<string, ApiValue>[];
  total: number;
}

// The API has no catalogs or schemas; these two names stand for "the API" and its version.
const CATALOG = "api";
const SCHEMA = "v1";

// The API takes no SQL. The one statement that can be answered is "every item of a resource".
const SELECT_ALL = /^\s*select\s+\*\s+from\s+(?:"?[A-Za-z_][\w$]*"?\.){0,2}"?([A-Za-z_][\w$]*)"?\s*;?\s*$/i;

const ARROW: Record<FieldType, () => DataType> = {
  integer: () => new Int32(),
  number: () => new Float64(),
  string: () => new Utf8(),
  date: () => new DateDay(),
};

const CODES: Record<string, string> = { unknown_field: "UNKNOWN_COLUMN" };

/** The resource a base query reads, or a refusal that says why it cannot be answered. */
function resourceOf(query: ViewQuery | undefined): string {
  const sql = query?.baseSql ?? "";
  const name = SELECT_ALL.exec(sql)?.[1];
  if (name) return name;
  if (/;\s*\S/.test(sql)) throw new QueryError("Only one statement can be run, and the stock API runs none but SELECT * FROM <resource>.", { code: "MULTIPLE_STATEMENTS" });
  if (!/^\s*(select|with)\b/i.test(sql)) throw new QueryError("The stock API is read-only: it only answers SELECT * FROM <resource>.", { code: "NOT_READ_ONLY" });
  throw new QueryError('The stock API runs no SQL. The only query it can answer is "SELECT * FROM <resource>"; filters, sorts, columns and the page go in the view query.', { code: "ENGINE" });
}

/** One filter value as the API takes it for a field of this type. */
function apiValue(value: Value | undefined, field: ApiField | undefined, column: string): string | number {
  const kind = value?.kind;
  if (!kind || kind.case === undefined) throw new QueryError(`The filter on ${column} is missing a value.`, { code: "ENGINE" });
  if (kind.case === "boolValue") throw new QueryError(`The stock API has no true or false values to compare ${column} with.`, { code: "ENGINE" });
  const raw: string | number = typeof kind.value === "bigint" ? Number(kind.value) : (kind.value as string | number);
  if (!field) return kind.case === "decimalValue" ? Number(raw) : raw;
  if (field.type === "integer" || field.type === "number") {
    const number = typeof raw === "number" ? raw : raw.trim() === "" ? Number.NaN : Number(raw);
    if (!Number.isFinite(number)) throw new QueryError(`${column} is a number, and "${raw}" is not one.`, { code: "ENGINE" });
    return number;
  }
  if (field.type === "date") {
    const text = String(raw);
    const day = /^(\d{4}-\d{2}-\d{2})(?:[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)?)?$/.exec(text)?.[1];
    if (!day) throw new QueryError(`${column} is a date with no time of day (YYYY-MM-DD), and the stock API cannot compare it with "${text}".`, { code: "ENGINE" });
    return day;
  }
  return String(raw);
}

/** A filter as the API's `where` objects. Every one must hold, so BETWEEN and NOT IN are made of several. */
function wheresOf(filter: Filter, fields: ApiField[]): Where[] {
  const column = filter.column;
  const field = fields.find((f) => f.name === column);
  const need = (count: number) => {
    if (filter.values.length !== count) throw new QueryError(`The filter on ${column} takes ${count === 1 ? "one value" : `${count} values`}, and got ${filter.values.length}.`, { code: "ENGINE" });
  };
  const one = (op: string): Where[] => {
    need(1);
    return [{ field: column, op, value: apiValue(filter.values[0], field, column) }];
  };
  const text = (op: string): Where[] => {
    need(1);
    const kind = filter.values[0]?.kind;
    if (kind?.case !== "stringValue") throw new QueryError(`The stock API matches text only: the filter on ${column} needs a text value.`, { code: "ENGINE" });
    return [{ field: column, op, value: kind.value }];
  };
  switch (filter.operator) {
    case FilterOperator.EQ:
      return one("eq");
    case FilterOperator.NEQ:
      return one("ne");
    case FilterOperator.LT:
      return one("lt");
    case FilterOperator.LTE:
      return one("lte");
    case FilterOperator.GT:
      return one("gt");
    case FilterOperator.GTE:
      return one("gte");
    case FilterOperator.IN:
      return [{ field: column, op: "in", value: filter.values.map((v) => apiValue(v, field, column)) }];
    case FilterOperator.NOT_IN:
      // No "not in" in the API: "differs from each" is the same thing. A null is in neither, as in SQL.
      return [{ field: column, op: "notnull" }, ...filter.values.map((v) => ({ field: column, op: "ne", value: apiValue(v, field, column) }))];
    case FilterOperator.BETWEEN:
      // No "between" in the API: from the first value to the second, both included.
      need(2);
      return [
        { field: column, op: "gte", value: apiValue(filter.values[0], field, column) },
        { field: column, op: "lte", value: apiValue(filter.values[1], field, column) },
      ];
    case FilterOperator.CONTAINS:
      return text("contains");
    case FilterOperator.STARTS_WITH:
      return text("prefix");
    case FilterOperator.ENDS_WITH:
      return text("suffix");
    case FilterOperator.IS_NULL:
      return [{ field: column, op: "null" }];
    case FilterOperator.IS_NOT_NULL:
      return [{ field: column, op: "notnull" }];
    default:
      throw new QueryError(`The filter on ${column} has no operator the stock API knows.`, { code: "ENGINE" });
  }
}

/** Refuses what the API has no way to do, in words. */
function refuseUnsupported(query: ViewQuery | undefined): void {
  const no = (what: string): never => {
    throw new QueryError(`The stock API cannot ${what}.`, { code: "ENGINE" });
  };
  if (!query) return;
  if (query.parameters.length > 0) no("take query parameters: it runs no SQL");
  if (query.groupBy.length > 0) no("group rows");
  if (query.buckets.length > 0) no("bucket rows by time or by width");
  if (query.derived.length > 0) no("work out derived measures");
  if (query.sample && query.sample.rows > 0) no("take a random sample");
  if (query.page?.cursor) no("page by cursor: it pages by limit and offset");
  for (const item of query.aggregates) {
    if (item.function !== AggregateFunction.COUNT) no("aggregate: the only summary it gives is a count of the items that match");
  }
}

/**
 * A DataSource over the stock list's REST API.
 *
 * Each part of a `ViewQuery` becomes a query parameter of
 * `GET /v1/resources/{name}/items`: filters are `where`, sorts are `sort`,
 * columns are `fields` and the page is `limit` and `offset`. The API does the
 * work and answers with only that window; nothing is filtered, sorted or
 * trimmed here. What the API cannot do (SQL other than
 * `SELECT * FROM <resource>`, grouping, aggregates other than a count,
 * buckets, samples, cursors, plans, time travel) is refused with an error
 * that says so.
 */
export function restDataSource(options: RestDataSourceOptions): DataSource {
  const base = options.baseUrl.replace(/\/+$/, "");
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const sourceId = options.sourceId ?? "stock";
  const running = new Map<string, AbortController>();

  const get = async <T>(path: string, params?: URLSearchParams, signal?: AbortSignal): Promise<T> => {
    const search = params?.toString();
    let reply: Response;
    try {
      reply = await doFetch(`${base}${path}${search ? `?${search}` : ""}`, { method: "GET", headers: { accept: "application/json" }, signal });
    } catch (error) {
      if (signal?.aborted) throw new QueryError("The query was cancelled.", { code: "CANCELLED" });
      throw new Error(`Could not reach the stock API: ${error instanceof Error ? error.message : String(error)}`);
    }
    const text = await reply.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    if (!reply.ok) {
      const error = (body as { error?: { code?: unknown; detail?: unknown } } | undefined)?.error;
      if (typeof error?.detail === "string" && error.detail !== "") {
        const code = typeof error.code === "string" ? error.code : "";
        throw new QueryError(error.detail, { code: CODES[code] ?? "ENGINE", engineCode: code });
      }
      throw new Error(`The stock API answered ${reply.status}${reply.statusText ? ` ${reply.statusText}` : ""}.`);
    }
    if (body === undefined) throw new Error("The stock API answered with something that is not JSON.");
    return body as T;
  };

  const checkSource = (id: string | undefined) => {
    if ((id ?? "") !== sourceId) throw new QueryError(`There is no source "${id ?? ""}" here. The only one is "${sourceId}".`, { code: "ENGINE" });
  };

  const resourcePath = (name: string) => `/v1/resources/${encodeURIComponent(name)}`;
  const fieldsOf = async (resource: string, signal?: AbortSignal) => (await get<{ fields: ApiField[] }>(`${resourcePath(resource)}/schema`, undefined, signal)).fields;

  /** The `where` parameters of a view query. */
  const paramsOf = (query: ViewQuery | undefined, fields: ApiField[], extra: Where[] = []): URLSearchParams => {
    const params = new URLSearchParams();
    for (const where of [...(query?.filters ?? []).flatMap((f) => wheresOf(f, fields)), ...extra]) params.append("where", JSON.stringify(where));
    return params;
  };

  /** The `where`, `sort` and `fields` parameters of a view query over items. */
  const itemParams = (query: ViewQuery | undefined, fields: ApiField[]): URLSearchParams => {
    const params = paramsOf(query, fields);
    const sorts = query?.sorts ?? [];
    if (sorts.length > 0) {
      params.set(
        "sort",
        sorts.map((s) => `${s.column}:${s.direction === SortDirection.DESC ? "desc" : "asc"}:${s.nulls === NullOrder.FIRST ? "nulls_first" : "nulls_last"}`).join(","),
      );
    }
    if (query && query.columns.length > 0) params.set("fields", query.columns.join(","));
    return params;
  };

  /** How many items match the filters, from the API's own `total`, asking for no items. */
  const total = async (resource: string, query: ViewQuery | undefined, fields: ApiField[], extra: Where[], signal?: AbortSignal): Promise<number> => {
    const params = paramsOf(query, fields, extra);
    params.set("limit", "0");
    return (await get<Items>(`${resourcePath(resource)}/items`, params, signal)).total;
  };

  /** A count aggregate, as the extra condition it puts on the items counted. */
  const countWhere = (item: Aggregate): Where[] => (item.column === "" ? [] : [{ field: item.column, op: "notnull" }]);

  /** Checks that the sorts, columns and page of a summary name only its own outputs. A summary is one row. */
  const checkSummary = (query: ViewQuery): string[] => {
    const aliases = query.aggregates.map((a) => a.alias);
    if (aliases.some((a) => a === "")) throw new QueryError("Every aggregate needs an alias.", { code: "ENGINE" });
    for (const name of [...query.sorts.map((s) => s.column), ...query.columns]) {
      if (!aliases.includes(name)) throw new QueryError(`There is no column "${name}" in the summary.`, { code: "UNKNOWN_COLUMN" });
    }
    if ((query.page?.offset ?? 0n) > 0n) throw new QueryError("The stock API cannot page a summary: it is one row.", { code: "ENGINE" });
    return query.columns.length > 0 ? query.columns : aliases;
  };

  return {
    async *execute(init, callOptions) {
      const started = Date.now();
      const request = create(ExecuteRequestSchema, init);
      checkSource(request.sourceId);
      if (request.timeTravel) throw new QueryError("The stock API has no time travel.", { code: "ENGINE" });
      const query = request.query;
      const resource = resourceOf(query);
      refuseUnsupported(query);

      // One signal for the caller's abort and for cancel(queryId).
      const controller = new AbortController();
      const outer = callOptions?.signal;
      const stop = () => controller.abort();
      if (outer?.aborted) controller.abort();
      else outer?.addEventListener("abort", stop, { once: true });
      if (request.queryId) running.set(request.queryId, controller);
      const signal = controller.signal;
      const cancelled = () => new QueryError("The query was cancelled.", { code: "CANCELLED" });

      try {
        if (signal.aborted) throw cancelled();
        const fields = await fieldsOf(resource, signal);
        let table: Table;
        let more = false;
        const notices: { severity: NoticeSeverity; code: string; message: string }[] = [];
        let nativeTypes: string[];

        if (query && query.aggregates.length > 0) {
          // Counts only: each is the API's `total` for the filters, read without any items.
          const names = checkSummary(query);
          const counts = new Map<string, number>();
          for (const item of query.aggregates) counts.set(item.alias, await total(resource, query, fields, countWhere(item), signal));
          table = new Table(Object.fromEntries(names.map((name) => [name, vectorFromArray([counts.get(name) ?? null], new Float64())])));
          nativeTypes = names.map(() => "number");
        } else {
          const params = itemParams(query, fields);
          const sorts = query?.sorts ?? [];
          const columns = query?.columns ?? [];
          const limit = query?.page?.limit ?? 0;
          const offset = query?.page?.offset ?? 0n;
          if (limit > 0) params.set("limit", String(limit));
          if (offset > 0n) params.set("offset", String(offset));
          const reply = await get<Items>(`${resourcePath(resource)}/items`, params, signal);

          // The reply as an Arrow table, in the order asked for, typed by the API's schema.
          const names = columns.length > 0 ? columns : fields.map((f) => f.name);
          const typed = names.map((name) => {
            const field = fields.find((f) => f.name === name);
            if (!field) throw new QueryError(`There is no field "${name}".`, { code: "UNKNOWN_COLUMN" });
            return field;
          });
          table = new Table(
            Object.fromEntries(
              typed.map((field) => {
                const cells = reply.items.map((item) => {
                  const cell = item[field.name] ?? null;
                  return field.type === "date" && typeof cell === "string" ? Date.parse(`${cell}T00:00:00Z`) : cell;
                });
                return [field.name, vectorFromArray(cells, ARROW[field.type]())];
              }),
            ),
          );
          nativeTypes = typed.map((f) => f.type);
          more = Number(offset) + reply.items.length < reply.total;
          if (limit > 0 && sorts.length === 0) notices.push({ severity: NoticeSeverity.INFO, code: "UNSTABLE_PAGE_ORDER", message: "Paging without a sort: the stock API gives no fixed order." });
        }

        const encoded = encodeTable(table, request.batchRows);
        yield create(ExecuteResponseSchema, {
          part: {
            case: "header",
            value: {
              arrowSchema: encoded.schema,
              executedSql: query?.baseSql ?? "",
              rewriteMode: RewriteMode.NONE,
              queryId: request.queryId,
              notices,
              columns: table.schema.fields.map((f, i) => ({ name: f.name, nativeType: nativeTypes[i] ?? "", sortable: true, filterable: true })),
            },
          },
        });
        for (const batch of encoded.batches) {
          if (signal.aborted) throw cancelled();
          yield create(ExecuteResponseSchema, { part: { case: "batch", value: { arrowBatch: batch.bytes, rowCount: BigInt(batch.rows) } } });
        }
        if (signal.aborted) throw cancelled();
        yield create(ExecuteResponseSchema, {
          part: { case: "footer", value: { totalRowsReturned: BigInt(table.numRows), nextCursor: "", truncated: more, elapsedMs: BigInt(Date.now() - started) } },
        });
      } finally {
        outer?.removeEventListener("abort", stop);
        if (request.queryId && running.get(request.queryId) === controller) running.delete(request.queryId);
      }
    },

    async count(init, callOptions) {
      const request = create(CountRequestSchema, init);
      checkSource(request.sourceId);
      if (request.timeTravel) throw new QueryError("The stock API has no time travel.", { code: "ENGINE" });
      const signal = callOptions?.signal;
      if (signal?.aborted) throw new QueryError("The query was cancelled.", { code: "CANCELLED" });
      const query = request.query;
      const resource = resourceOf(query);
      refuseUnsupported(query);
      const fields = await fieldsOf(resource, signal);
      if (query && query.aggregates.length > 0) {
        // A summary with no grouping is one row. The filters are still sent, so a bad one is refused.
        checkSummary(query);
        await total(resource, query, fields, [], signal);
        return create(CountResponseSchema, { rowCount: 1n, estimated: false });
      }
      // The sorts and columns go too, so the API refuses a name it does not know, as execute would.
      const params = itemParams(query, fields);
      params.set("limit", "0");
      const reply = await get<Items>(`${resourcePath(resource)}/items`, params, signal);
      return create(CountResponseSchema, { rowCount: BigInt(reply.total), estimated: false });
    },

    async explain() {
      throw new Error("The stock API has no plan to explain: it runs no SQL.");
    },

    async cancel(init) {
      const controller = running.get(create(CancelRequestSchema, init).queryId);
      if (!controller) return create(CancelResponseSchema, { cancelled: false });
      controller.abort();
      return create(CancelResponseSchema, { cancelled: true });
    },

    async listSources() {
      return create(ListSourcesResponseSchema, {
        sources: [{ id: sourceId, displayName: "Stock API", readOnly: true, capabilities: { cancel: true, explain: false, exactCount: true } }],
      });
    },

    async testSource(init, callOptions) {
      const started = Date.now();
      if (init.target?.case !== "id") throw new Error("Only the stock API itself can be tested here.");
      checkSource(init.target.value);
      try {
        const { resources } = await get<{ resources: { name: string }[] }>("/v1/resources", undefined, callOptions?.signal);
        return create(TestSourceResponseSchema, { ok: true, message: "Connected", elapsedMs: BigInt(Date.now() - started), checks: resources.map((r) => ({ name: r.name, ok: true, message: "Listed" })) });
      } catch (error) {
        return create(TestSourceResponseSchema, { ok: false, message: error instanceof Error ? error.message : String(error), elapsedMs: BigInt(Date.now() - started) });
      }
    },

    async listCatalogs(init) {
      checkSource(init.sourceId);
      return create(ListCatalogsResponseSchema, { catalogs: [{ name: CATALOG, comment: "The stock API" }] });
    },

    async listSchemas(init) {
      const request = create(ListSchemasRequestSchema, init);
      checkSource(request.sourceId);
      return create(ListSchemasResponseSchema, { schemas: [{ catalog: CATALOG, name: SCHEMA }] });
    },

    async listTables(init, callOptions) {
      const request = create(ListTablesRequestSchema, init);
      checkSource(request.sourceId);
      const { resources } = await get<{ resources: { name: string; title?: string }[] }>("/v1/resources", undefined, callOptions?.signal);
      // The API lists every resource at once and has no search, so the names (not rows) are matched and paged here.
      const search = request.search.toLowerCase();
      const found = resources.filter((r) => r.name.toLowerCase().includes(search));
      const from = Number.parseInt(request.pageToken || "0", 10) || 0;
      const to = request.pageSize > 0 ? from + request.pageSize : found.length;
      return create(ListTablesResponseSchema, {
        tables: found.slice(from, to).map((r) => ({ ref: { catalog: CATALOG, schema: SCHEMA, table: r.name }, kind: TableKind.TABLE, comment: r.title ?? "" })),
        nextPageToken: to < found.length ? String(to) : "",
      });
    },

    async describeTable(init, callOptions) {
      const request = create(DescribeTableRequestSchema, init);
      checkSource(request.sourceId);
      const name = request.ref?.table ?? "";
      if (name === "") throw new Error("Name the table to describe.");
      const fields = await fieldsOf(name, callOptions?.signal);
      const rows = await total(name, undefined, fields, [], callOptions?.signal);
      return create(DescribeTableResponseSchema, {
        table: {
          summary: { ref: { catalog: CATALOG, schema: SCHEMA, table: name }, kind: TableKind.TABLE },
          rowCount: BigInt(rows),
          columns: fields.map((f, i) => ({ name: f.name, nativeType: f.type, arrowType: String(ARROW[f.type]()), nullable: f.nullable, ordinal: i + 1 })),
        },
      });
    },

    // No time travel, so no snapshots.
    async listSnapshots(init) {
      checkSource(init.sourceId);
      return create(ListSnapshotsResponseSchema, {});
    },
  };
}
