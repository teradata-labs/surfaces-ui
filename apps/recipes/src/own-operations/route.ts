import { type DescMessage, type JsonValue, type MessageShape, fromJson, toJson } from "@bufbuild/protobuf";
import type { OperationActor, ServerOperations } from "@surfaces-ui/data/server";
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

/** Who is calling, by your own sign-in. This one reads a session cookie; yours is whatever your app already has. */
export type Session = (request: Request) => OperationActor | undefined | Promise<OperationActor | undefined>;

const json = (status: number, body: JsonValue) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const read = <S extends DescMessage>(schema: S, value: JsonValue | undefined): MessageShape<S> => fromJson(schema, value ?? {}, { ignoreUnknownFields: true });
const MAX_BODY = 64 * 1024;

/**
 * A route handler for operations: `(Request) => Response`, which is what a Next.js `route.ts` exports as `POST`,
 * and what a worker or `Bun.serve` takes as it is. The body is `{ call, request }` with the request as protobuf
 * JSON; the reply is the response as protobuf JSON.
 */
export function operationsRoute(operations: ServerOperations, session: Session): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== "POST") return json(405, { message: "Use POST." });
    // A page on another site cannot send JSON without asking first, and a form cannot send it at all.
    if (!request.headers.get("content-type")?.startsWith("application/json")) return json(415, { message: "Send JSON." });
    const text = await request.text();
    if (text.length > MAX_BODY) return json(413, { message: "The request is too large." });
    let body: { call?: string; request?: JsonValue };
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      return json(400, { message: "The request is not JSON." });
    }
    try {
      switch (body.call) {
        case "listOperations":
          return json(200, toJson(ListOperationsResponseSchema, await operations.listOperations(read(ListOperationsRequestSchema, body.request))));
        case "getOperation":
          return json(200, toJson(GetOperationResponseSchema, await operations.getOperation(read(GetOperationRequestSchema, body.request))));
        case "run":
          // The actor comes from the session, here on the server. Nothing in the body says who is calling.
          return json(200, toJson(RunOperationResponseSchema, await operations.runAs(await session(request), read(RunOperationRequestSchema, body.request), { signal: request.signal })));
        case "listRuns":
          return json(200, toJson(ListOperationRunsResponseSchema, await operations.listRuns(read(ListOperationRunsRequestSchema, body.request))));
        default:
          return json(400, { message: "No such call." });
      }
    } catch (error) {
      // A request that does not fit the contract, or an operation asked for by `getOperation` that is not there.
      return json(400, { message: error instanceof Error && /^No operation/.test(error.message) ? error.message : "The request could not be read." });
    }
  };
}
