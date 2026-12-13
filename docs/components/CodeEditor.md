# CodeEditor

`import { CodeEditor } from "@surfaces-ui/components";`

Edits code in SQL, Python, Go, JavaScript, TypeScript, JSX, TSX, HTML, CSS, JSON, Markdown or YAML, each loaded only when used: highlighting in the theme's code colours, completion, folding, search and replace (Cmd/Ctrl+F), run on Cmd/Ctrl+Enter, and format on Shift+Alt+F. SQL and JSON format themselves; for another language pass your own formatter. JSON is checked as it is typed, and problems you pass are marked where they are. For SQL with a dialect and a schema, use `SqlEditor`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `value` | string | yes | The code. The host holds it. |
| `language` | "sql" \| "python" \| "go" \| "javascript" \| "typescript" \| "jsx" \| "tsx" \| "html" \| "css" \| "json" \| "markdown" \| "yaml" \| "text" |  | Highlighting, folding and completion. Defaults to text. |
| `readOnly` | boolean |  |  |
| `placeholder` | string |  |  |
| `lineNumbers` | boolean |  | Line numbers and fold markers. Defaults to true. |
| `label` | string |  | Accessible name. Defaults to "Code editor". |
| `minHeight` | number |  | In px; defaults to 120. It grows with its content up to maxHeight. |
| `maxHeight` | number |  | In px; defaults to 480. |
| `resizable` | boolean |  | A handle on the bottom edge to drag it taller or shorter. Defaults to true; a height a person gave it wins over maxHeight. |
| `problems` | object[] |  | Marked in the text, each with its message on hover. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `format`: **Your own formatter.** Formats a language the editor has no formatter for (Prettier, or gofmt or Black behind your own route).
- `assist`: **Agent help.** An `EditorAssist`: suggestions shown greyed after a pause in typing (Tab takes one, Escape leaves it), a box to describe what to write or change, a Fix on each marked problem, and Explain. `agentEditorAssist(backend)` from `@surfaces-ui/chat` makes one from any agent. Nothing is put in the text until a person takes it, and each answer says who gave it.
- `schema`: **A JSON Schema.** For JSON: keys and values offered as you type with their types and descriptions, a key's description on hover, and what does not fit marked with the name probably meant. `catalogEditorSchema(catalog, "page" | "components" | "component")` from `@surfaces-ui/document` gives one for a catalog. Make it once and keep it.

## Callbacks

- `onChange`: Every change, as the whole text. Required: the host holds the value.
- `onRun`: Cmd/Ctrl+Enter, with the selected text or all of it.

## Example

```tsx
<CodeEditor
  value="def total(rows):\n    return sum(row[\"amount\"] for row in rows)\n"
  language="python"
  label="Script"
  onChange={…}
  onRun={…}
/>
```
