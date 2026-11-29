---
"@surfaces-ui/components": patch
"@surfaces-ui/mcp": patch
---

`SchemaExplorer` keeps tables of the same name in different databases apart. Rows that shared a name were drawn on top of one another once one was opened, and opening one opened them all with the first one's columns. Each table is now known by its catalog, schema and name; the schema is shown before the name when the list holds more than one, and `SchemaRef` carries `catalog` and `schema` when the source gives them.
