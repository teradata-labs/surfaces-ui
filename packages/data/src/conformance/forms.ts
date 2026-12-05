import type { JsonObject } from "@bufbuild/protobuf";
import { FieldType, type SubmitResponse } from "@surfaces-ui/proto";
import type { FormSpec, Forms } from "../forms.js";
import { type Check, type CheckInfo, type ConformanceReport, type RunOptions, calling, fail, runChecks, show } from "./report.js";

export const CONFORMANCE_FORM_ID = "conformance-feedback";

/**
 * The form the checks submit to. Define it on your backend
 * (`formDefinitions([conformanceForm])` gives the contract's definition),
 * then give the page's `Forms` client to `checkForms`.
 */
export const conformanceForm: FormSpec = {
  id: CONFORMANCE_FORM_ID,
  title: "Conformance feedback",
  description: "Submissions made by the conformance checks.",
  fields: [
    { name: "name", label: "Name", type: "text", required: true, maxLength: 40 },
    { name: "rating", label: "Rating", type: "integer", required: true, min: 1, max: 5 },
    { name: "topic", label: "Topic", type: "choice", options: ["bug", "idea"] },
    { name: "seen_on", label: "Seen on", type: "date" },
    { name: "steps", label: "Steps to see it", type: "longtext", visibleWhen: { field: "topic", equals: "bug" } },
  ],
};

interface Context {
  forms: Forms;
  unique(label: string): string;
}

const good = (ctx: Context, extra: JsonObject = {}): JsonObject => ({ name: ctx.unique("name"), rating: 4, ...extra });

async function submit(ctx: Context, values: JsonObject, extra: { idempotencyKey?: string; formId?: string } = {}): Promise<SubmitResponse> {
  return calling("submit", () => ctx.forms.submit({ formId: extra.formId ?? CONFORMANCE_FORM_ID, values, ...(extra.idempotencyKey ? { idempotencyKey: extra.idempotencyKey } : {}) }));
}

async function stored(ctx: Context): Promise<{ id: string; values: JsonObject | undefined }[]> {
  const out: { id: string; values: JsonObject | undefined }[] = [];
  let token = "";
  for (let page = 0; page < 100; page++) {
    const reply = await calling("listSubmissions", () => ctx.forms.listSubmissions({ formId: CONFORMANCE_FORM_ID, pageSize: 100, pageToken: token }));
    out.push(...reply.submissions.map((s) => ({ id: s.id, values: s.values as JsonObject | undefined })));
    token = reply.nextPageToken;
    if (!token) break;
  }
  return out;
}

const checks: Check<Context>[] = [
  {
    id: "define.list",
    title: "listForms and getForm give the form's fields as defined",
    async run(ctx) {
      const list = await calling("listForms", () => ctx.forms.listForms({}));
      if (!list.forms.some((f) => f.id === CONFORMANCE_FORM_ID)) fail(`listForms gave [${list.forms.map((f) => f.id).join(", ")}], without "${CONFORMANCE_FORM_ID}". Define conformanceForm on the backend the client reaches.`);
      const { form } = await calling("getForm", () => ctx.forms.getForm({ id: CONFORMANCE_FORM_ID }));
      const fields = (form?.fields ?? []).map((f) => `${f.name}:${FieldType[f.type]}`).join(", ");
      const want = "name:TEXT, rating:INTEGER, topic:CHOICE, seen_on:DATE, steps:TEXT";
      if (fields !== want) fail(`getForm gave the fields [${fields}]; the form defines [${want}], in that order.`);
      const steps = form!.fields.find((f) => f.name === "steps");
      if (steps?.visibleWhen?.field !== "topic") fail(`The field "steps" lost its visibleWhen on the way (${show(steps?.visibleWhen)}). The browser draws by it: serve the definition whole.`);
      return `${form!.fields.length} fields.`;
    },
  },
  {
    id: "define.missing",
    title: "getForm of a form that is not there is refused",
    async run(ctx) {
      try {
        const reply = await ctx.forms.getForm({ id: "conformance-no-such-form" });
        if (reply.form) return fail(`getForm of an id nobody defined answered with the form "${reply.form.id}".`);
        return "Answered with no form.";
      } catch {
        return "Rejected.";
      }
    },
  },
  {
    id: "submit.stores",
    title: "A valid submission is stored as checked: numbers as numbers, blanks as null",
    async run(ctx) {
      const name = ctx.unique("name");
      const reply = await submit(ctx, { name, rating: "4", topic: "idea", seen_on: "2024-02-29" });
      const s = reply.submission;
      if (!s) return fail(`Submitted good values. Expected a submission back; got none, with the message ${show(reply.message)} and field errors ${show(reply.fieldErrors.map((e) => `${e.field}: ${e.message}`))}.`);
      if (!s.id || s.formId !== CONFORMANCE_FORM_ID || Number.isNaN(Date.parse(s.submittedAt))) fail(`The submission lost a field: expected an id, the form's id and a submittedAt time; got ${show({ id: s.id, formId: s.formId, submittedAt: s.submittedAt })}.`);
      const values = s.values as JsonObject;
      if (values.rating !== 4 || values.name !== name || values.steps !== null) fail(`Sent rating "4" as text and no steps. Expected the stored values to have rating 4 as a number and steps null; got ${show(values)}. Store the values checkSubmission returns, not the ones that were sent.`);
      return `Stored as ${s.id}.`;
    },
  },
  {
    id: "submit.invalid",
    title: "A submission with any error names each field and stores nothing",
    async run(ctx) {
      const before = (await stored(ctx)).length;
      const reply = await submit(ctx, { rating: 9, topic: "praise", seen_on: "2024-02-30", table: "users" });
      if (reply.submission) fail("Submitted bad values and a submission came back. A submission with any error stores nothing.");
      const fields = reply.fieldErrors.map((e) => e.field).sort().join(", ");
      if (fields !== "name, rating, seen_on, table, topic") fail(`Sent no name, rating 9, a topic that is not an option, a date that does not exist and a field the form does not have. Expected an error for each of name, rating, seen_on, table, topic; got [${fields}]. Check with checkSubmission(form, values) from @surfaces-ui/data, as every backend does.`);
      if (reply.fieldErrors.some((e) => !e.message)) fail("A field error has no message for the person.");
      const after = (await stored(ctx)).length;
      if (after !== before) fail(`${after - before} submission(s) were stored for values that did not pass.`);
      return "Five fields named; nothing stored.";
    },
  },
  {
    id: "submit.hidden-field",
    title: "A field that was not asked for stores nothing, whatever was sent",
    async run(ctx) {
      const reply = await submit(ctx, good(ctx, { topic: "idea", steps: "sent though the field is hidden" }));
      const values = reply.submission?.values as JsonObject | undefined;
      if (!values) return fail(`Expected a submission; got the message ${show(reply.message)}.`);
      if (values.steps !== null) fail(`"steps" is asked for only while topic is "bug". Sent topic "idea" with steps filled in; expected steps stored as null, got ${show(values.steps)}.`);
      return "Stored as null.";
    },
  },
  {
    id: "submit.unknown-form",
    title: "A submission to a form that is not there stores nothing",
    async run(ctx) {
      try {
        const reply = await ctx.forms.submit({ formId: "conformance-no-such-form", values: { name: "x" } });
        if (reply.submission) return fail("A submission to a form nobody defined was stored. A client names a form the backend defines; it never makes one.");
        return `Answered with no submission: ${show(reply.message)}`;
      } catch {
        return "Rejected.";
      }
    },
  },
  {
    id: "submit.once",
    title: "The same idempotency key stores once and answers with the first submission",
    async run(ctx) {
      const key = ctx.unique("key");
      const values = good(ctx);
      const first = await submit(ctx, values, { idempotencyKey: key });
      const again = await submit(ctx, values, { idempotencyKey: key });
      if (!first.submission || again.submission?.id !== first.submission.id) fail(`Submitted twice under one idempotency key. Expected the first submission (${show(first.submission?.id)}) both times; the second answered ${show(again.submission?.id)}.`);
      const times = (await stored(ctx)).filter((s) => s.values?.name === values.name).length;
      if (times !== 1) fail(`Submitted twice under one idempotency key; it is stored ${times} times. A double press stores once.`);
      return "Stored once.";
    },
  },
  {
    id: "list.newest-first",
    title: "listSubmissions is newest first, by form and by page",
    async run(ctx) {
      const names = [ctx.unique("first"), ctx.unique("second"), ctx.unique("third")];
      for (const name of names) await submit(ctx, good(ctx, { name }));
      const page = await calling("listSubmissions", () => ctx.forms.listSubmissions({ formId: CONFORMANCE_FORM_ID, pageSize: 2 }));
      const got = page.submissions.map((s) => (s.values as JsonObject).name);
      if (got.length !== 2 || got[0] !== names[2] || got[1] !== names[1]) fail(`Submitted three in a row, then asked for the two newest. Expected [${names[2]}, ${names[1]}]; got ${show(got)}. The newest comes first, also when several arrive within one millisecond.`);
      if (!page.nextPageToken) fail("listSubmissions with pageSize 2 gave no nextPageToken, though there are more.");
      const next = await calling("listSubmissions", () => ctx.forms.listSubmissions({ formId: CONFORMANCE_FORM_ID, pageSize: 2, pageToken: page.nextPageToken }));
      if ((next.submissions[0]?.values as JsonObject | undefined)?.name !== names[0]) fail(`The second page should begin with ${names[0]}; it begins with ${show((next.submissions[0]?.values as JsonObject | undefined)?.name)}.`);
      const other = await calling("listSubmissions", () => ctx.forms.listSubmissions({ formId: "conformance-no-such-form" }));
      if (other.submissions.length > 0) fail("listSubmissions for another form's id returned submissions: formId must filter.");
      return "Newest first, two pages.";
    },
  },
];

/** Every check `checkForms` runs, in order. */
export const formsChecks: readonly CheckInfo[] = checks.map(({ id, title }) => ({ id, title }));

/** Checks a `Forms` backend that defines `conformanceForm`. It stores about eight submissions to that form. */
export function checkForms(forms: Forms, options: RunOptions = {}): Promise<ConformanceReport> {
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  let n = 0;
  return runChecks("Forms", checks, { forms, unique: (label) => `${label}-${stamp}-${++n}` }, options);
}
