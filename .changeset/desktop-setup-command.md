---
"@surfaces-ui/mcp": minor
---

`surfaces-mcp setup` sets the Claude desktop app up to draw inline views from your database. It lists the database servers the app already has, asks which one to show data from, and writes the Surfaces entry into the app's config for you: the same command, with its program's full path, and the same sign-in, copied inside that file and never shown. A database that is not there is asked for, the connection string typed unseen. `setup --sample` sets up the sample data only.
