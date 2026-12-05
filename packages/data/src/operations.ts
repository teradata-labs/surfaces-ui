import { create, type DescMessage, type JsonObject, type MessageInitShape } from "@bufbuild/protobuf";
import {
  ApprovalRisk,
  FieldErrorSchema,
  FormDefinitionSchema,
  type GetOperationRequestSchema,
  type GetOperationResponse,
  type ListOperationRunsRequestSchema,
  type ListOperationRunsResponse,
  type ListOperationsRequestSchema,
  type ListOperationsResponse,
  type OperationDefinition,
  type OperationDefinitionSchema,
  OperationEffect,
  type RunOperationRequestSchema,
  type RunOperationResponse,
} from "@surfaces-ui/proto";
import type { CallOptions } from "./datasource.js";
import { type CheckedValues, type FormSpec, checkSubmission, formFields } from "./forms.js";

type Unary<Req extends DescMessage, Res> = (request: MessageInitShape<Req>, options?: CallOptions) => Promise<Res>;

/**
 * Where an app sends a change. Separate from DataSource because it writes.
 * Operations, what they change and who may run them are defined by the
 * backend; a client names an operation and sends arguments, never SQL, a
 * table, a path or an address.
 */
export interface Operations {
  listOperations: Unary<typeof ListOperationsRequestSchema, ListOperationsResponse>;
  getOperation: Unary<typeof GetOperationRequestSchema, GetOperationResponse>;
  /**
   * Checks the arguments and the caller, asks for approval where the
   * operation needs it, and runs it. It answers with a status for everything
   * a person can cause; it rejects only when the call itself could not be made.
   */
  run: Unary<typeof RunOperationRequestSchema, RunOperationResponse>;
  /** What ran, newest first. Never the argument values. */
  listRuns: Unary<typeof ListOperationRunsRequestSchema, ListOperationRunsResponse>;
}

/** Who is running an operation, as the server's own session says. Never read from the request. */
export interface OperationActor {
  id: string;
  name: string;
}

/**
 * Operations on the server's side of the wire: `runAs` takes who the server
 * says is signed in. A server calls `runAs`; `run` is `runAs` with whoever
 * the backend's own `actor` option gives.
 */
export interface ServerOperations extends Operations {
  runAs(actor: OperationActor | undefined, request: MessageInitShape<typeof RunOperationRequestSchema>, options?: CallOptions): Promise<RunOperationResponse>;
}

/** One row an operation applies to, when it was given `matching`. */
export interface OperationRow {
  /** The row's value in the operation's `matchingKey` column, as text. */
  key: string;
  values: Record<string, unknown>;
}

/** What an operation's own code is told about the call. */
export interface OperationContext {
  /** Who the server says is signed in. Undefined where the server has no sign-in. */
  actor?: OperationActor;
  operationId: string;
  runId: string;
  surfaceId: string;
  route: string;
  signal?: AbortSignal;
  /**
   * For a run over `matching`: every row the query matched when the server
   * ran it again, less the rows `allow` refused. Never more than the batch limit.
   */
  rows?: OperationRow[];
}

/** What an operation's own code answers. */
export interface OperationOutcome {
  /** How many records changed. Defaults to the number of rows for a run over `matching`, less those skipped. */
  affected?: number;
  /** Small: the key of what was made, a count. Never rows. */
  result?: JsonObject;
  /** A sentence for the person. */
  message?: string;
  /** Rows left alone, and why. Any makes the run `PARTIAL`. */
  skipped?: { key: string; reason: string }[];
}

/** Thrown by an operation's `run` when the record changed since it was read, before it writes anything. The message is shown to the person. */
export class StaleOperationError extends Error {
  constructor(message = "This changed since you read it. Read it again, then try once more.") {
    super(message);
    this.name = "StaleOperationError";
  }
}

/**
 * Thrown by an operation's `run` to fail with a sentence for the person. Any
 * other error is answered with a plain "it failed", since its message may
 * hold a value or a detail of the server.
 */
export class OperationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperationError";
  }
}

/** An operation as plain config: what `surfaces.config.ts` declares, with the developer's own code. */
export interface OperationSpec {
  id: string;
  title?: string;
  /** What it does, for the person asked to approve and for an agent choosing an operation. */
  description?: string;
  effect: "create" | "update" | "delete" | "call";
  /** Shown to people so they know what changes, such as a source and table name. */
  target?: string;
  /** The arguments, declared and checked like a form's fields. */
  args: FormSpec["fields"];
  /**
   * `low` runs on a press; `high` and `irreversible` need a person's approval
   * each time. Left out: `low` for a create or an update of one record,
   * `high` for a delete, a call outside the data and anything that takes `matching`.
   */
  risk?: "low" | "high" | "irreversible";
  /** The person who approves must say why. */
  reasonRequired?: boolean;
  /** Sources whose views should read again after it runs. */
  refreshes?: string[];
  /** May be given `matching`: a read-only query whose rows it applies to. Needs `matchingKey`. */
  takesMatching?: boolean;
  /** The column of a matching row that is its key. */
  matchingKey?: string;
  /**
   * Whether this caller may run it, decided on the server for every call:
   * once for the call, and once more for each row of a run over `matching`
   * (a row it refuses is skipped). Left out, anyone who can reach the server may.
   */
  allow?(ctx: OperationContext, args: JsonObject, row?: OperationRow): boolean | Promise<boolean>;
  /**
   * The change itself. It must be safe for any caller `allow` admits, with
   * any arguments that pass their fields. Throw `StaleOperationError` when
   * the record changed since it was read, `OperationError` to fail with a
   * sentence for the person.
   */
  run(args: JsonObject, ctx: OperationContext): OperationOutcome | void | Promise<OperationOutcome | void>;
}

const OPERATION_ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const EFFECTS: Record<OperationSpec["effect"], OperationEffect> = { create: OperationEffect.CREATE, update: OperationEffect.UPDATE, delete: OperationEffect.DELETE, call: OperationEffect.CALL };
const RISKS: Record<NonNullable<OperationSpec["risk"]>, ApprovalRisk> = { low: ApprovalRisk.LOW, high: ApprovalRisk.HIGH, irreversible: ApprovalRisk.IRREVERSIBLE };

/** Turns operation config into the definitions any `Operations` backend serves. The code in it stays on the server. */
export function operationDefinitions(operations: OperationSpec[]): MessageInitShape<typeof OperationDefinitionSchema>[] {
  const seen = new Set<string>();
  return operations.map((op) => {
    if (!OPERATION_ID.test(op.id)) throw new Error(`Operation id "${op.id}" must be lower case letters, digits and dashes.`);
    if (seen.has(op.id)) throw new Error(`Two operations are called "${op.id}".`);
    seen.add(op.id);
    if (!Object.hasOwn(EFFECTS, op.effect)) throw new Error(`Operation "${op.id}": effect must be create, update, delete or call.`);
    if (op.risk !== undefined && !Object.hasOwn(RISKS, op.risk)) throw new Error(`Operation "${op.id}": risk must be low, high or irreversible.`);
    if (op.takesMatching && !op.matchingKey) throw new Error(`Operation "${op.id}" takes matching, so it must name the column that is a row's key (matchingKey).`);
    if (typeof op.run !== "function") throw new Error(`Operation "${op.id}" has no run function.`);
    const risk = op.risk ?? (op.effect === "delete" || op.effect === "call" || op.takesMatching ? "high" : "low");
    return {
      id: op.id,
      title: op.title ?? op.id,
      description: op.description ?? "",
      args: formFields(`Operation "${op.id}"`, op.args),
      effect: EFFECTS[op.effect],
      target: op.target ?? "",
      risk: RISKS[risk],
      reasonRequired: op.reasonRequired ?? false,
      refreshes: op.refreshes ?? [],
      takesMatching: op.takesMatching ?? false,
    };
  });
}

/**
 * Checks arguments against an operation's fields with the code that checks a
 * form, so a field means the same in both. An argument the operation does not
 * declare is an error. Used by every backend, and by `validateApp` on literals.
 */
export function checkOperationArgs(definition: Pick<OperationDefinition, "args">, args: JsonObject | undefined): CheckedValues {
  const known = new Set(definition.args.map((f) => f.name));
  const checked = checkSubmission(create(FormDefinitionSchema, { fields: definition.args }), args);
  return { values: checked.values, errors: checked.errors.map((e) => (known.has(e.field) ? e : create(FieldErrorSchema, { field: e.field, message: "This operation takes no such argument." }))) };
}

/** Whether an operation needs a person's approval each time it runs. */
export const operationNeedsApproval = (definition: Pick<OperationDefinition, "risk">) => definition.risk === ApprovalRisk.HIGH || definition.risk === ApprovalRisk.IRREVERSIBLE;
