# RecordForm

One record, shown and changed: a ticket, a customer, a booking. It reads the record with `sql` and `recordKey` (one row; the key is bound as a filter, never written into the SQL) and saves it by running the operation `save.operation`, which the server defines. The fields are that operation's arguments (label, type, required, options and limits are the server's): `fields` only chooses which to show and in what order, and a column the operation does not take is shown to read. Never describe a field here. `sql` must read every column the operation takes. Give `version` (a column that changes with each save) so a save over someone else's change is refused and the person keeps what they typed. With no `recordKey`, `sourceId` and `sql`, it is a form for a new record: `save.operation` creates it, and `save.then` can go to its page with the key the operation answered (`{ "@path": "/@run/<this id>/result/id" }`). The record is at `/@record/<this id>` for other components to read; what the person changed and has not saved is at `draft` (`/draft/<this id>` unless given). The app asks before leaving unsaved changes. Deleting is not part of it: use a Button that runs a delete operation. For values that are not a record's own (a request, a survey), use Form.

## Props

- `label`: string — What the record is, for assistive technology and the question asked before leaving: "Ticket".
- `sourceId` (optional): string | binding | call — Where the record is read from. Leave out, with `sql` and `recordKey`, for a new record.
- `sql` (optional): string | binding | call — A single read-only SELECT statement that reads every column the operation takes. The key goes in `recordKey`, never in the SQL.
- `recordKey` (optional): { column: string, value: string | number | binding } — Which record. Leave out for a new one.
- `fields` (optional): array of string — Which fields to show, in order: arguments of the operation to edit, other columns of `sql` to read. Left out: every argument.
- `save`: { operation: string, then?: call, label?: string } — How it is saved. The server checks the values and who is asking, and asks the person to approve where the operation needs it.
- `version` (optional): string — A column of `sql` that changes whenever the record does, sent with a save. The operation takes an argument of the same name.
- `mode` (optional): "read" | "edit" — "read" shows the record with an Edit button; "edit" (the default) opens on the fields.
- `draft` (optional): binding — Where the unsaved changes are kept, by field. Defaults to `/draft/<this id>`.
- `back` (optional): string — A route of the app to offer when the record is not found: "/tickets".
- `errorMessage` (optional): string | binding | call — What to say in place of the engine's error text when the record cannot be read.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.RecordForm
  label="Ticket"
  sourceId="support"
  sql="SELECT id, subject, status, assignee, resolution, version FROM tickets"
  recordKey={{ column: "id", value: { "@path": "/@route/id" } }}
  fields={["subject", "status", "assignee", "resolution"]}
  save={{ operation: "update-ticket", then: { "@call": "navigate", args: { to: "/tickets" } } }}
  version="version"
  back="/tickets"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "ticket",
  "component": "RecordForm",
  "label": "Ticket",
  "sourceId": "support",
  "sql": "SELECT id, subject, status, assignee, resolution, version FROM tickets",
  "recordKey": {
    "column": "id",
    "value": {
      "@path": "/@route/id"
    }
  },
  "fields": [
    "subject",
    "status",
    "assignee",
    "resolution"
  ],
  "save": {
    "operation": "update-ticket",
    "then": {
      "@call": "navigate",
      "args": {
        "to": "/tickets"
      }
    }
  },
  "version": "version",
  "back": "/tickets"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "ticket",
  "elements": {
    "ticket": {
      "type": "RecordForm",
      "props": {
        "label": "Ticket",
        "sourceId": "support",
        "sql": "SELECT id, subject, status, assignee, resolution, version FROM tickets",
        "recordKey": {
          "column": "id",
          "value": {
            "$state": "/@route/id"
          }
        },
        "fields": [
          "subject",
          "status",
          "assignee",
          "resolution"
        ],
        "save": {
          "operation": "update-ticket",
          "then": {
            "@call": "navigate",
            "args": {
              "to": "/tickets"
            }
          }
        },
        "version": "version",
        "back": "/tickets"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-record-form
  label="Ticket"
  source-id="support"
  sql="SELECT id, subject, status, assignee, resolution, version FROM tickets"
  record-key='{"column":"id","value":{"@path":"/@route/id"}}'
  fields='["subject","status","assignee","resolution"]'
  save='{"operation":"update-ticket","then":{"@call":"navigate","args":{"to":"/tickets"}}}'
  version="version"
  back="/tickets"
></sf-record-form>
```
