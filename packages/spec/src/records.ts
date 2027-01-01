import { z } from "zod";
import { type ComponentDefinition, RUN_THEN, dataBinding, dynamicString, extendCatalog, functionCall } from "@surfaces-ui/document";
import { basicsCatalog } from "./basics.js";

const OPERATION_ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const THEN = functionCall.refine((call) => RUN_THEN.includes(call["@call"]), { message: "`then` is one `navigate` or `setValue` call, run once the record is saved." });

/**
 * The components an app about records needs, as a set: listed by `appCatalog` (the basics and these) and by
 * `analyticsCatalog`, so a record form means the same under both. A team's own catalog takes them with
 * `extendCatalog(appCatalog, { … })`. Plan: docs/plans/record-components.md.
 */
export const recordComponents = {
  RecordForm: {
    description:
      "One record, shown and changed: a ticket, a customer, a booking. It reads the record with `sql` and `recordKey` (one row; the key is bound as a filter, never written into the SQL) and saves it by running the operation `save.operation`, which the server defines. " +
      "The fields are that operation's arguments (label, type, required, options and limits are the server's): `fields` only chooses which to show and in what order, and a column the operation does not take is shown to read. Never describe a field here. " +
      "`sql` must read every column the operation takes. Give `version` (a column that changes with each save) so a save over someone else's change is refused and the person keeps what they typed. " +
      "With no `recordKey`, `sourceId` and `sql`, it is a form for a new record: `save.operation` creates it, and `save.then` can go to its page with the key the operation answered (`{ \"@path\": \"/@run/<this id>/result/id\" }`). " +
      "The record is at `/@record/<this id>` for other components to read; what the person changed and has not saved is at `draft` (`/draft/<this id>` unless given). The app asks before leaving unsaved changes. " +
      "Deleting is not part of it: use a Button that runs a delete operation. For values that are not a record's own (a request, a survey), use Form.",
    props: {
      label: z.string().min(1).describe("What the record is, for assistive technology and the question asked before leaving: \"Ticket\"."),
      sourceId: dynamicString.optional().describe("Where the record is read from. Leave out, with `sql` and `recordKey`, for a new record."),
      sql: dynamicString.optional().describe("A single read-only SELECT statement that reads every column the operation takes. The key goes in `recordKey`, never in the SQL."),
      recordKey: z
        .strictObject({
          column: z.string().min(1).describe("The column that tells records apart. The operation takes an argument of the same name."),
          value: z.union([z.string(), z.number(), dataBinding]).describe("The key of the record to show: usually `{ \"@path\": \"/@route/id\" }`."),
        })
        .optional()
        .describe("Which record. Leave out for a new one."),
      fields: z.array(z.string().min(1)).min(1).max(40).optional().describe("Which fields to show, in order: arguments of the operation to edit, other columns of `sql` to read. Left out: every argument."),
      save: z
        .strictObject({
          operation: z.string().regex(OPERATION_ID).describe("The id of the operation that saves, written out: one the app lists in `operations`."),
          then: THEN.optional().describe("One `navigate` or `setValue` call, run once it is saved."),
          label: z.string().optional().describe("The button's words. Defaults to \"Save\"."),
        })
        .describe("How it is saved. The server checks the values and who is asking, and asks the person to approve where the operation needs it."),
      version: z.string().min(1).optional().describe("A column of `sql` that changes whenever the record does, sent with a save. The operation takes an argument of the same name."),
      mode: z.enum(["read", "edit"]).optional().describe("\"read\" shows the record with an Edit button; \"edit\" (the default) opens on the fields."),
      draft: dataBinding.optional().describe("Where the unsaved changes are kept, by field. Defaults to `/draft/<this id>`."),
      back: z.string().regex(/^\/(?!\/)/).optional().describe("A route of the app to offer when the record is not found: \"/tickets\"."),
      errorMessage: dynamicString.optional().describe("What to say in place of the engine's error text when the record cannot be read."),
    },
    query: { columns: ["recordKey/column", "fields/*", "version"] },
    runs: ["save"],
    example: {
      id: "ticket",
      component: "RecordForm",
      label: "Ticket",
      sourceId: "support",
      sql: "SELECT id, subject, status, assignee, resolution, version FROM tickets",
      recordKey: { column: "id", value: { "@path": "/@route/id" } },
      fields: ["subject", "status", "assignee", "resolution"],
      save: { operation: "update-ticket", then: { "@call": "navigate", args: { to: "/tickets" } } },
      version: "version",
      back: "/tickets",
    },
  },
} satisfies Record<string, ComponentDefinition>;

/** The names of the record components, in catalog order. */
export const RECORD_COMPONENT_NAMES = Object.keys(recordComponents) as (keyof typeof recordComponents)[];

/**
 * The app catalog: the basics and the record components, with no charts and no query tools. For an app that is a
 * ticket queue, an admin page or a booking tool, whose agent prompt should not carry seventy analytics components.
 */
export const appCatalog = extendCatalog(basicsCatalog, {
  id: "urn:surfaces:catalog:app:v1",
  title: "Surfaces app",
  description: "Apps about records: the basic components (layout, text, links, buttons, inputs and forms, navigation), plus a form that shows one record and saves it through an operation the server defines.",
  components: recordComponents,
});
