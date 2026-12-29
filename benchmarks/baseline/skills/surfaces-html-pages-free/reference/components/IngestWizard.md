# IngestWizard
Steps a person through bringing new files in: where they are, what the engine finds there, and which columns to keep, rename and retype. It writes configuration to review; it loads nothing.
- `sourceId`: string | binding | call
- `location` (optional): string — Where the files are, to start from.
- `format` (optional): "parquet" | "delta" | "iceberg" | "csv" | "json"
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"ingest","component":"IngestWizard","sourceId":"lake","format":"parquet","location":"s3://acme-lake/landing/orders/*.parquet"}`
As a tag:
```html
<sf-ingest-wizard
  source-id="lake"
  format="parquet"
  location="s3://acme-lake/landing/orders/*.parquet"
></sf-ingest-wizard>
```
