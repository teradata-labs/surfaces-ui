---
"@surfaces-ui/mcp": patch
---

`surfaces-mcp --help` (or `-h`) prints the commands and their options and exits; it used to start the server and wait. `--version` (or `-v`) prints the version. A first argument that is not `install`, `setup` or `--config` now prints the help to stderr and exits with code 2 and starts nothing. With no arguments the server runs, as before.
