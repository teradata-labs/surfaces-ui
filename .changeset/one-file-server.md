---
"@surfaces-ui/mcp": minor
"@surfaces-ui/dev-server": patch
---

`npx @surfaces-ui/mcp` now installs one bundled server and the few packages that load their own files (DuckDB, the SQL parser, Apache Arrow): 13 packages and about 150 MB, down from 75 packages and 267 MB (0.6.0, installed the same way), so the first start downloads about half as much. Starting once installed takes as long as before. Using `registerSurfacesApps` or `mcpDataSource` from code now needs `@surfaces-ui/agent`, `@surfaces-ui/data`, `@surfaces-ui/proto`, `@surfaces-ui/spec`, the MCP SDK, `@bufbuild/protobuf` and `zod` installed beside it; they are optional peers. The dev server's `seeds` option also takes `{ dataDir }`, to read the sample datasets' files from another folder.
