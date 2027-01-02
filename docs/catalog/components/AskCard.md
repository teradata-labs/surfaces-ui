# AskCard

Asks a person one thing and waits for them without blocking the run. One component for every kind, one `answer` event whatever they do: `answer` (a text box; Send or I don't know), `choice` (`options` as cards, optionally `allowOther`; nothing is picked until they choose), `file` (they pick a file, which goes to the app, not to you; the event carries only the file names), `connector` (a source to connect; Connect, then Continue, or Skip this step), `approval` (a held action: its `sql`, `statements`, `engine` and why it is `held`; Approve or Reject with a note; SQL that is too long is opened in full before it can be approved), `review` (a result to check, with a short `summary` list; Approve or Request changes). Write one clear `question`. Give `step` and `run` only inside a run. Set `settled` (`{ action, value?, note?, files? }`) to show it answered, read-only. The event context carries `kind`, `action` and what that action has: `value`, `note`, `choice`, `files`. When you cannot continue without the choice, use DecisionCard; for a plan of several steps, PlanReview.

## Props

- `kind`: "answer" | "choice" | "file" | "connector" | "approval" | "review"
- `question`: string | binding | call — The one clear question, or for a connector what to connect and why.
- `asker` (optional): { name: string } — The agent or step asking, by the name the person knows it by. Left out, the title names no one: "An answer is needed".
- `title` (optional): string | binding | call — Replaces "<name> needs an answer".
- `step` (optional): string — In a run only: "Step 1 of 2".
- `run` (optional): string — In a run only: the run's name.
- `placeholder` (optional): string — For `answer`: hint text in the box.
- `options` (optional): array of { id: string, label: string, description?: string } — For `choice`.
- `allowOther` (optional): boolean — For `choice`: adds "Something else…", which opens a text box.
- `types` (optional): array of string — For `file`: the kinds of file asked for, as extensions ("PDF"). Left out: everything chat attachments take.
- `maxSizeMb` (optional): number — For `file`: the largest file, in MB.
- `multiple` (optional): boolean — For `file`: more than one file.
- `workspaceFiles` (optional): boolean — For `file`: offers From workspace files, which answers `attach` with the value "workspace".
- `connector` (optional): { name: string, connected?: boolean } — For `connector`. Update `connected` when it is; the button becomes Continue.
- `sql` (optional): string — For `approval`: the held SQL.
- `statements` (optional): integer, 1 or more — For `approval`: how many statements.
- `engine` (optional): string — For `approval`: where it would run, such as Teradata.
- `held` (optional): string — For `approval`: why it is held, such as "Held by Safe defaults: writes need a review".
- `truncated` (optional): boolean — For `approval`: you cut the SQL short.
- `summary` (optional): array of string — For `review`: a short list of what was found.
- `busy` (optional): boolean — The answer is being sent: the buttons wait.
- `error` (optional): string — Something went wrong sending the answer.
- `settled` (optional): { action: "send" | "skip" | "choose" | "approve" | "reject" | "request_changes" | "connect" | "continue" | "attach", value?: string, note?: string, choice?: string, files?: array of string } — Already answered: the card is shown read-only with what was answered.
- `action`: { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **answer**: When a person answers, whatever the kind. `action` says what they did; the other fields carry what that action has. Adds `kind` (the kind of question), `action` (what the person did), `value` (the words sent, the label of the option chosen, or "workspace" for files from the workspace), `note` (the reason given with a rejection or a request for changes), `choice` (the id of the option chosen, or "other"), `files` (the names of the files attached; never their contents).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.AskCard
  kind="choice"
  question="Which database should I load the tables into?"
  asker={{ name: "Data agent" }}
  options={[{ id: "sales", label: "sales", description: "Where the revenue tables live." }, { id: "sandbox", label: "sandbox", description: "A scratch area." }]}
  allowOther
  action={{ event: { name: "answer" } }}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "database",
  "component": "AskCard",
  "kind": "choice",
  "question": "Which database should I load the tables into?",
  "asker": {
    "name": "Data agent"
  },
  "options": [
    {
      "id": "sales",
      "label": "sales",
      "description": "Where the revenue tables live."
    },
    {
      "id": "sandbox",
      "label": "sandbox",
      "description": "A scratch area."
    }
  ],
  "allowOther": true,
  "action": {
    "event": {
      "name": "answer"
    }
  }
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "database",
  "elements": {
    "database": {
      "type": "AskCard",
      "props": {
        "kind": "choice",
        "question": "Which database should I load the tables into?",
        "asker": {
          "name": "Data agent"
        },
        "options": [
          {
            "id": "sales",
            "label": "sales",
            "description": "Where the revenue tables live."
          },
          {
            "id": "sandbox",
            "label": "sandbox",
            "description": "A scratch area."
          }
        ],
        "allowOther": true,
        "action": {
          "event": {
            "name": "answer"
          }
        }
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-ask-card
  kind="choice"
  question="Which database should I load the tables into?"
  asker='{"name":"Data agent"}'
  options='[{"id":"sales","label":"sales","description":"Where the revenue tables live."},{"id":"sandbox","label":"sandbox","description":"A scratch area."}]'
  allow-other
  action='{"event":{"name":"answer"}}'
></sf-ask-card>
```
