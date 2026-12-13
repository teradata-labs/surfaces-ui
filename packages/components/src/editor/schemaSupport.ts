import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { EditorState, type Extension } from "@codemirror/state";
import { type EditorView, hoverTooltip } from "@codemirror/view";
import { editorChecks } from "./checks.js";
import { type JsonSchema, jsonCursor, jsonOptions, jsonSchemaProblems, keyInfo } from "./jsonSchema.js";

/**
 * A JSON editor that knows its schema: keys an object may still have and values a key takes, offered as you type with
 * their types and descriptions; a key's description on hover; and what does not fit the schema marked where it is,
 * with the name it was probably meant to be.
 */
export function jsonSchemaSupport(schema: JsonSchema): Extension {
  const complete = (context: CompletionContext): CompletionResult | null => {
    const text = context.state.doc.toString();
    const cursor = jsonCursor(text, context.pos);
    if (!cursor) return null;
    // Only when asked, or once something is typed: an empty object does not open a list on its own.
    if (!context.explicit && !cursor.typed && cursor.kind === "value" && !/[:[,]\s*$/.test(text.slice(Math.max(0, context.pos - 20), context.pos))) return null;
    const options = jsonOptions(schema, cursor);
    if (!options.length) return null;
    // Inside a string the list is filtered by what follows the quote, and the whole string is replaced, the closing
    // quote the editor added included, so a key is not left with two.
    const from = cursor.quoted ? cursor.from + 1 : cursor.from;
    const apply = (insert: string) =>
      cursor.quoted
        ? (view: EditorView, _c: Completion, at: number, to: number) => {
            const end = view.state.sliceDoc(to, to + 1) === '"' ? to + 1 : to;
            view.dispatch({ changes: { from: at - 1, to: end, insert }, selection: { anchor: at - 1 + insert.length }, userEvent: "input.complete" });
          }
        : insert;
    return {
      from,
      options: options.map(
        (option, i): Completion => ({
          // Filtered by the words, shown as they are written: a string value with its quotes.
          label: option.kind === "property" ? option.label : typeof JSON.parse(option.insert) === "string" ? (JSON.parse(option.insert) as string) : option.insert,
          ...(option.kind === "value" ? { displayLabel: option.insert } : {}),
          apply: apply(option.insert),
          type: option.kind === "property" ? "property" : "enum",
          ...(option.detail ? { detail: option.required ? `${option.detail}, required` : option.detail } : {}),
          ...(option.info ? { info: option.info } : {}),
          // Required keys first, then the schema's own order.
          boost: option.required ? 50 - Math.min(i, 49) : -Math.min(i, 99),
        }),
      ),
      validFor: cursor.quoted ? /^[^"]*$/ : /^[\w$@.-]*$/,
    };
  };
  return [
    EditorState.languageData.of(() => [{ autocomplete: complete }]),
    editorChecks.of((view) => jsonSchemaProblems(schema, view.state.doc.toString()).map((p) => ({ ...p, severity: "error" as const }))),
    hoverTooltip((view, pos) => {
      const found = keyInfo(schema, view.state.doc.toString(), pos);
      if (!found) return null;
      return {
        pos: found.from,
        end: found.to,
        above: true,
        create: () => {
          const dom = document.createElement("div");
          dom.className = "sf-editor-hint";
          const head = document.createElement("div");
          head.className = "sf-editor-hint-head";
          head.textContent = `${found.name}: ${found.type}`;
          dom.append(head);
          if (found.description) {
            const body = document.createElement("div");
            body.textContent = found.description;
            dom.append(body);
          }
          return { dom };
        },
      };
    }),
  ];
}
