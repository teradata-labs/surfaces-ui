---
"@surfaces-ui/sql": patch
"@surfaces-ui/engine-teradata": patch
"@surfaces-ui/engine-duckdb": patch
"@surfaces-ui/engine-datafusion": patch
"@surfaces-ui/datasource-duckdb-wasm": patch
"@surfaces-ui/data": patch
"@surfaces-ui/components": patch
"@surfaces-ui/agent-loom": patch
"@surfaces-ui/agent-openai": patch
"@surfaces-ui/seeds": patch
"@surfaces-ui/pipelines": patch
"@surfaces-ui/discovery": patch
"@surfaces-ui/document": patch
---

Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.

- **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
- **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
- **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
