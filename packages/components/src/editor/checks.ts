import type { Diagnostic } from "@codemirror/lint";
import { Facet } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

/**
 * A language's own checks (JSON's syntax, a schema's rules), run a moment after typing stops and shown with the host's
 * `problems`. CodeMirror's `linter()` is not used for these: each run of it replaces every diagnostic, the host's too.
 */
export const editorChecks = Facet.define<(view: EditorView) => readonly Diagnostic[]>();

/** How long typing must pause before the checks run, in ms. */
export const CHECK_PAUSE = 300;
