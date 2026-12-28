# FileBrowser
A tree of folders and files: a source's storage (only the places it may read) and, with `local`, folders the person opens from their own computer, which their browser reads and nothing uploads. It shows names, sizes, dates and which table reads a file, never what a file holds. Use it when the data a person means is still files: to find what to bring in, or to see what a table reads. The event is sent with `path`, `name`, `place` and `format` when they open a file. You cannot read a local file; ask the person to load it.
- `sourceId` (optional): string | binding | call — List this source's storage. Leave out to offer only folders on the person's computer.
- `local` (optional): boolean — Offer "Open a folder on this computer".
- `height` (optional): integer, 200 to 1200
- `checkboxes` (optional): boolean — A check mark on every row that can be picked, so a person sees they can pick several (Ctrl or ⌘ click and Shift click do the same).
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
Sends:
- **open**: When a person opens a file (Enter or a double click). Adds `path` (the file's path in its place), `name` (the file's name), `place` (the source id, or local:<folder> for a folder on their computer), `format` (parquet, csv, json, delta or iceberg, or empty).
Example: `{"id":"files","component":"FileBrowser","sourceId":"lake","local":true,"height":360,"action":{"event":{"name":"open_file"}}}`
As a tag:
```html
<sf-file-browser
  source-id="lake"
  local
  height="360"
  action='{"event":{"name":"open_file"}}'
></sf-file-browser>
```
