/**
 * A small made-up REST API, of the kind a team already has: a stock list
 * with one resource, a few query parameters and JSON replies. It knows
 * nothing of Surfaces UI. The recipe's adapter is written over it.
 *
 *   GET /v1/resources
 *     -> { "resources": [{ "name": "conformance_items", "title": "Stock items" }] }
 *
 *   GET /v1/resources/{name}/schema
 *     -> { "name": ..., "fields": [{ "name": "id", "type": "integer", "nullable": false }, ...] }
 *     A field's type is "integer", "number", "string" or "date" (a date is "YYYY-MM-DD" text).
 *
 *   GET /v1/resources/{name}/items
 *     -> { "items": [{ ... }], "total": 12 }
 *     `total` is the number of items that match the filters, before `limit` and `offset`.
 *     Query parameters, all optional:
 *       where   Repeatable; every one must hold. Each is a JSON object, URL-encoded:
 *                 { "field": "quantity", "op": "gte", "value": 5 }
 *               op is one of
 *                 eq, ne, lt, lte, gt, gte   compare with `value` (a string, a number, or a date as text)
 *                 in                         `value` is a list; the field equals any of them
 *                 contains, prefix, suffix   `value` is text, matched as it is, ignoring case
 *                 null, notnull              take no value
 *               There is no "between" and no "not in". A null field matches only `null`.
 *       sort    Comma-separated, in order of importance: field:asc|desc:nulls_first|nulls_last
 *                 sort=quantity:desc:nulls_last,id:asc:nulls_last
 *       fields  Comma-separated field names to return, in that order. Default: all.
 *       limit   The most items to return. Default: all.
 *       offset  Items to skip first. Default 0.
 *
 *   Errors are a 4xx status with { "error": { "code": "unknown_field", "detail": "..." } }.
 *   Codes: unknown_resource, unknown_field, bad_request, not_found.
 *
 * The API cannot group or aggregate, and has no plan to explain.
 */
export interface StockItem {
  [field: string]: string | number | null;
}

interface Field {
  name: string;
  type: "integer" | "number" | "string" | "date";
  nullable: boolean;
}

const FIELDS: Field[] = [
  { name: "id", type: "integer", nullable: false },
  { name: "name", type: "string", nullable: false },
  { name: "category", type: "string", nullable: true },
  { name: "quantity", type: "integer", nullable: true },
  { name: "price", type: "number", nullable: false },
  { name: "added", type: "date", nullable: false },
];

const RESOURCE = "conformance_items";

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
  ) {
    super(detail);
  }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Where = { field: string; op: string; value?: unknown };

function field(name: string): Field {
  const found = FIELDS.find((f) => f.name === name);
  if (!found) throw new ApiError(400, "unknown_field", `There is no field "${name}".`);
  return found;
}

function compare(a: string | number, b: unknown): number {
  if (typeof a === "number") {
    if (typeof b !== "number") throw new ApiError(400, "bad_request", "A number field is compared with a number.");
    return a - b;
  }
  if (typeof b !== "string") throw new ApiError(400, "bad_request", "A text or date field is compared with text.");
  return a < b ? -1 : a > b ? 1 : 0;
}

function holds(item: StockItem, where: Where): boolean {
  const value = item[field(where.field).name] ?? null;
  if (where.op === "null") return value === null;
  if (where.op === "notnull") return value !== null;
  if (value === null) return false;
  const text = () => {
    if (typeof where.value !== "string") throw new ApiError(400, "bad_request", `"${where.op}" takes text.`);
    return [String(value).toLowerCase(), where.value.toLowerCase()] as const;
  };
  switch (where.op) {
    case "eq":
      return compare(value, where.value) === 0;
    case "ne":
      return compare(value, where.value) !== 0;
    case "lt":
      return compare(value, where.value) < 0;
    case "lte":
      return compare(value, where.value) <= 0;
    case "gt":
      return compare(value, where.value) > 0;
    case "gte":
      return compare(value, where.value) >= 0;
    case "in":
      if (!Array.isArray(where.value)) throw new ApiError(400, "bad_request", '"in" takes a list.');
      return where.value.some((v) => compare(value, v) === 0);
    case "contains":
      return text()[0].includes(text()[1]);
    case "prefix":
      return text()[0].startsWith(text()[1]);
    case "suffix":
      return text()[0].endsWith(text()[1]);
    default:
      throw new ApiError(400, "bad_request", `There is no op "${where.op}".`);
  }
}

function sorted(items: StockItem[], sort: string | null): StockItem[] {
  if (!sort) return items;
  const keys = sort.split(",").map((part) => {
    const [name = "", direction = "asc", nulls = "nulls_last"] = part.split(":");
    if (!["asc", "desc"].includes(direction) || !["nulls_first", "nulls_last"].includes(nulls)) throw new ApiError(400, "bad_request", `Cannot sort by "${part}".`);
    return { name: field(name).name, desc: direction === "desc", first: nulls === "nulls_first" };
  });
  return [...items].sort((a, b) => {
    for (const key of keys) {
      const x = a[key.name] ?? null;
      const y = b[key.name] ?? null;
      if (x === null || y === null) {
        if (x === null && y === null) continue;
        return (x === null) === key.first ? -1 : 1;
      }
      const result = compare(x, y);
      if (result !== 0) return key.desc ? -result : result;
    }
    return 0;
  });
}

const whole = (text: string | null, name: string): number | undefined => {
  if (text === null) return undefined;
  if (!/^\d+$/.test(text)) throw new ApiError(400, "bad_request", `${name} must be a whole number.`);
  return Number(text);
};

/**
 * The API as a function from a `Request` to a `Response`, holding `items`.
 * In the recipe's test it stands in for the network: pass
 * `(input, init) => api(new Request(input, init))` as the adapter's `fetch`.
 */
export function stockApi(items: readonly StockItem[]): (request: Request) => Promise<Response> {
  return async (request) => {
    // What `fetch` itself does with a request that was stopped.
    if (request.signal.aborted) throw new DOMException("This operation was aborted", "AbortError");
    try {
      if (request.method !== "GET") throw new ApiError(405, "bad_request", "Use GET.");
      const url = new URL(request.url);
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] !== "v1" || parts[1] !== "resources") throw new ApiError(404, "not_found", "No such path.");
      if (parts.length === 2) return json(200, { resources: [{ name: RESOURCE, title: "Stock items" }] });
      if (parts[2] !== RESOURCE) throw new ApiError(404, "unknown_resource", `There is no resource "${parts[2]}".`);
      if (parts[3] === "schema" && parts.length === 4) return json(200, { name: RESOURCE, fields: FIELDS });
      if (parts[3] !== "items" || parts.length !== 4) throw new ApiError(404, "not_found", "No such path.");

      const wheres = url.searchParams.getAll("where").map((text) => {
        try {
          const where = JSON.parse(text) as Where;
          if (typeof where?.field !== "string" || typeof where.op !== "string") throw new Error("shape");
          return where;
        } catch {
          throw new ApiError(400, "bad_request", "where must be a JSON object with field and op.");
        }
      });
      const matching = sorted(items.filter((item) => wheres.every((where) => holds(item, where))), url.searchParams.get("sort"));
      const names = url.searchParams.get("fields")?.split(",").map((name) => field(name).name);
      const offset = whole(url.searchParams.get("offset"), "offset") ?? 0;
      const limit = whole(url.searchParams.get("limit"), "limit");
      const page = matching.slice(offset, limit === undefined ? undefined : offset + limit);
      return json(200, { items: names ? page.map((item) => Object.fromEntries(names.map((name) => [name, item[name] ?? null]))) : page, total: matching.length });
    } catch (error) {
      if (error instanceof ApiError) return json(error.status, { error: { code: error.code, detail: error.message } });
      return json(500, { error: { code: "internal", detail: "Something went wrong." } });
    }
  };
}
