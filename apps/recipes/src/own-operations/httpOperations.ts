import { type DescMessage, type JsonValue, type MessageInitShape, type MessageShape, create, fromJson, toJson } from "@bufbuild/protobuf";
import type { Operations } from "@surfaces-ui/data";
import {
  GetOperationRequestSchema,
  GetOperationResponseSchema,
  ListOperationRunsRequestSchema,
  ListOperationRunsResponseSchema,
  ListOperationsRequestSchema,
  ListOperationsResponseSchema,
  RunOperationRequestSchema,
  RunOperationResponseSchema,
} from "@surfaces-ui/proto";

export interface HttpOperationsOptions {
  /** Where your route is, such as `/api/operations`. */
  url: string;
  /** Extra headers for each call, such as a CSRF token. The session cookie goes by itself on the same site. */
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
  fetch?: typeof fetch;
}

/** `Operations` over your own route: what a page is given, with no Surfaces server and no Connect client. */
export function httpOperations(options: HttpOperationsOptions): Operations {
  const send = options.fetch ?? fetch;
  async function call<Req extends DescMessage, Res extends DescMessage>(name: string, requestSchema: Req, responseSchema: Res, request: MessageInitShape<Req>, signal?: AbortSignal): Promise<MessageShape<Res>> {
    const response = await send(options.url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(await options.headers?.()) },
      body: JSON.stringify({ call: name, request: toJson(requestSchema, create(requestSchema, request)) }),
      credentials: "same-origin",
      ...(signal ? { signal } : {}),
    });
    const body = (await response.json().catch(() => ({}))) as JsonValue;
    // Everything a person can cause comes back as a status in a 200. Anything else is the call itself failing.
    if (!response.ok) throw new Error((body as { message?: string } | null)?.message ?? `The server answered ${response.status}.`);
    return fromJson(responseSchema, body, { ignoreUnknownFields: true });
  }
  return {
    listOperations: (request, o) => call("listOperations", ListOperationsRequestSchema, ListOperationsResponseSchema, request, o?.signal),
    getOperation: (request, o) => call("getOperation", GetOperationRequestSchema, GetOperationResponseSchema, request, o?.signal),
    run: (request, o) => call("run", RunOperationRequestSchema, RunOperationResponseSchema, request, o?.signal),
    listRuns: (request, o) => call("listRuns", ListOperationRunsRequestSchema, ListOperationRunsResponseSchema, request, o?.signal),
  };
}
