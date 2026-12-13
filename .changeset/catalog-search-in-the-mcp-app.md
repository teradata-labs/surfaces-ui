---
"@surfaces-ui/mcp": minor
---

Catalog search and table detail work inside the MCP app page. `DataSearch`, `ObjectDetail`, `RelationshipGraph`, `AskData` and `ContextBuilder`, drawn through `render_surface` or `show_dashboard`, are now answered by the server's `discovery` backend through a new hidden tool, `surfaces_discovery_rpc` (`mcpDiscovery` on the page side). The tool is read-only and for the app only: the model cannot call it, and nothing can be saved through it, so editing a description, certifying data and saving a context pack are refused in the page with a plain sentence. The `surfaces-mcp` server needs no new setting. A host that calls `registerSurfacesApps` itself passes a full `Discovery` as `discovery` to get this; one with `search` alone keeps `search_data` for the model as before.
