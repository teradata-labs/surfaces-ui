import { BinaryReader, WireType } from "@bufbuild/protobuf/wire";

/**
 * OpenTelemetry spans as OTLP/HTTP sends them (an `ExportTraceServiceRequest`, protobuf or JSON), read into plain
 * spans. Only what a story needs is read: ids, name, times, status, attributes, and the resource's attributes. Field
 * numbers are those of opentelemetry/proto/trace/v1/trace.proto and common/v1/common.proto.
 */
export type AttrValue = string | number | boolean | AttrValue[] | undefined;

export interface Span {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  /** Milliseconds since the epoch. */
  start: number;
  end: number;
  /** 0 unset, 1 ok, 2 error. */
  statusCode: number;
  statusMessage?: string;
  attributes: Record<string, AttrValue>;
  /** The resource's attributes (service.name, and Loom's session.id and agent.id). */
  resource: Record<string, AttrValue>;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const nanosToMs = (v: bigint | string | number | undefined) => (v === undefined || v === "" ? 0 : Number(BigInt(v) / 1000n) / 1000);

/** Reads OTLP protobuf. A malformed message gives the spans read before the fault. */
export function decodeOtlp(bytes: Uint8Array): Span[] {
  const spans: Span[] = [];
  try {
    each(new BinaryReader(bytes), (r, field) => {
      if (field !== 1) return false;
      // ResourceSpans
      let resource: Record<string, AttrValue> = {};
      const scoped: Uint8Array[] = [];
      each(new BinaryReader(r.bytes()), (rs, f) => {
        if (f === 1) resource = readResource(rs.bytes());
        else if (f === 2) scoped.push(rs.bytes());
        else return false;
        return true;
      });
      for (const s of scoped)
        each(new BinaryReader(s), (ss, f) => {
          if (f !== 2) return false;
          spans.push(readSpan(ss.bytes(), resource));
          return true;
        });
      return true;
    });
  } catch {
    // Keep what was read.
  }
  return spans;
}

/** Calls `read` for each field; when it returns false, the field is skipped. */
function each(r: BinaryReader, read: (r: BinaryReader, field: number, wire: WireType) => boolean) {
  while (r.pos < r.len) {
    const [field, wire] = r.tag();
    if (!read(r, field, wire)) r.skip(wire);
  }
}

function readResource(bytes: Uint8Array): Record<string, AttrValue> {
  const out: Record<string, AttrValue> = {};
  each(new BinaryReader(bytes), (r, f) => {
    if (f !== 1) return false;
    const [k, v] = readKeyValue(r.bytes());
    if (k) out[k] = v;
    return true;
  });
  return out;
}

function readSpan(bytes: Uint8Array, resource: Record<string, AttrValue>): Span {
  const span: Span = { traceId: "", spanId: "", name: "", start: 0, end: 0, statusCode: 0, attributes: {}, resource };
  each(new BinaryReader(bytes), (r, f, wire) => {
    switch (f) {
      case 1:
        span.traceId = hex(r.bytes());
        return true;
      case 2:
        span.spanId = hex(r.bytes());
        return true;
      case 4: {
        const parent = hex(r.bytes());
        if (parent && !/^0+$/.test(parent)) span.parentSpanId = parent;
        return true;
      }
      case 5:
        span.name = r.string();
        return true;
      case 7:
        if (wire !== WireType.Bit64) return false;
        span.start = nanosToMs(r.fixed64());
        return true;
      case 8:
        if (wire !== WireType.Bit64) return false;
        span.end = nanosToMs(r.fixed64());
        return true;
      case 9: {
        const [k, v] = readKeyValue(r.bytes());
        if (k) span.attributes[k] = v;
        return true;
      }
      case 15:
        each(new BinaryReader(r.bytes()), (st, sf) => {
          if (sf === 2) span.statusMessage = st.string();
          else if (sf === 3) span.statusCode = st.int32();
          else return false;
          return true;
        });
        return true;
      default:
        return false;
    }
  });
  return span;
}

function readKeyValue(bytes: Uint8Array): [string, AttrValue] {
  let key = "";
  let value: AttrValue;
  each(new BinaryReader(bytes), (r, f) => {
    if (f === 1) key = r.string();
    else if (f === 2) value = readAnyValue(r.bytes());
    else return false;
    return true;
  });
  return [key, value];
}

function readAnyValue(bytes: Uint8Array): AttrValue {
  let value: AttrValue;
  each(new BinaryReader(bytes), (r, f) => {
    switch (f) {
      case 1:
        value = r.string();
        return true;
      case 2:
        value = r.bool();
        return true;
      case 3:
        value = Number(r.int64());
        return true;
      case 4:
        value = r.double();
        return true;
      case 5: {
        const list: AttrValue[] = [];
        each(new BinaryReader(r.bytes()), (a, af) => {
          if (af !== 1) return false;
          list.push(readAnyValue(a.bytes()));
          return true;
        });
        value = list;
        return true;
      }
      default:
        // Key-value lists and bytes are not needed for a story.
        return false;
    }
  });
  return value;
}

/** Reads OTLP JSON (the protobuf JSON mapping: ids in hex, times as strings of nanoseconds). */
export function parseOtlpJson(value: unknown): Span[] {
  const spans: Span[] = [];
  const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  for (const rs of list((value as { resourceSpans?: unknown })?.resourceSpans)) {
    const resource = jsonAttributes((rs.resource as { attributes?: unknown } | undefined)?.attributes);
    for (const ss of list(rs.scopeSpans ?? rs.instrumentationLibrarySpans))
      for (const s of list(ss.spans)) {
        const status = (s.status ?? {}) as { code?: unknown; message?: unknown };
        const code = status.code === "STATUS_CODE_ERROR" ? 2 : status.code === "STATUS_CODE_OK" ? 1 : Number(status.code ?? 0) || 0;
        const parent = String(s.parentSpanId ?? "");
        spans.push({
          traceId: jsonId(s.traceId),
          spanId: jsonId(s.spanId),
          ...(parent && !/^0+$/.test(parent) ? { parentSpanId: jsonId(parent) } : {}),
          name: String(s.name ?? ""),
          start: nanosToMs(s.startTimeUnixNano as string | undefined),
          end: nanosToMs(s.endTimeUnixNano as string | undefined),
          statusCode: code,
          ...(status.message ? { statusMessage: String(status.message) } : {}),
          attributes: jsonAttributes(s.attributes),
          resource,
        });
      }
  }
  return spans;
}

/** OTLP JSON ids are hex; some exporters write base64 as the plain protobuf JSON mapping would. */
function jsonId(v: unknown): string {
  const s = String(v ?? "");
  if (/^[0-9a-f]+$/i.test(s)) return s.toLowerCase();
  try {
    return hex(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
  } catch {
    return s;
  }
}

function jsonAttributes(v: unknown): Record<string, AttrValue> {
  const out: Record<string, AttrValue> = {};
  for (const kv of Array.isArray(v) ? (v as { key?: string; value?: unknown }[]) : []) if (kv.key) out[kv.key] = jsonValue(kv.value);
  return out;
}

function jsonValue(v: unknown): AttrValue {
  const a = (v ?? {}) as Record<string, unknown>;
  if ("stringValue" in a) return String(a.stringValue);
  if ("boolValue" in a) return a.boolValue === true;
  if ("intValue" in a) return Number(a.intValue);
  if ("doubleValue" in a) return Number(a.doubleValue);
  if ("arrayValue" in a) return (((a.arrayValue as { values?: unknown[] })?.values ?? []) as unknown[]).map(jsonValue);
  return undefined;
}
