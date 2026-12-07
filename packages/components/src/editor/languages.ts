import type { Extension } from "@codemirror/state";
import type { CodeLanguage } from "./languageNames.js";

/**
 * The language, loaded only when an editor asks for it, so a page with one SQL box does not carry Python, Go and the
 * rest. Each brings its own highlighting, folding and completion (JavaScript's knows the words in scope, HTML its tags
 * and attributes, CSS its properties).
 */
export async function loadLanguage(language: CodeLanguage): Promise<Extension> {
  switch (language) {
    case "sql":
      return (await import("@codemirror/lang-sql")).sql();
    case "python":
      return (await import("@codemirror/lang-python")).python();
    case "go":
      return (await import("@codemirror/lang-go")).go();
    case "javascript":
      return (await import("@codemirror/lang-javascript")).javascript();
    case "typescript":
      return (await import("@codemirror/lang-javascript")).javascript({ typescript: true });
    case "jsx":
      return (await import("@codemirror/lang-javascript")).javascript({ jsx: true });
    case "tsx":
      return (await import("@codemirror/lang-javascript")).javascript({ jsx: true, typescript: true });
    case "html":
      return (await import("@codemirror/lang-html")).html();
    case "css":
      return (await import("@codemirror/lang-css")).css();
    case "json": {
      const { json, jsonParseLinter } = await import("@codemirror/lang-json");
      const { linter } = await import("@codemirror/lint");
      // JSON is checked as it is typed: a missing comma is marked where it is.
      return [json(), linter(jsonParseLinter(), { delay: 300 })];
    }
    case "markdown":
      return (await import("@codemirror/lang-markdown")).markdown();
    case "yaml":
      return (await import("@codemirror/lang-yaml")).yaml();
    default:
      return [];
  }
}
