# Security policy

## Reporting a vulnerability

Report it privately, not in a public issue. On this repository open the **Security** tab, choose **Report a vulnerability**, and say what you found, which package and version, and how to reproduce it. That is GitHub's private vulnerability reporting: only the maintainers see the report, and the fix is discussed with you there until it is released.

If the button is not there, open an issue that asks for a private channel and gives no detail of the problem.

## Which versions get fixes

The latest release. Surfaces UI is before 1.0, every `@surfaces-ui/*` package is published at one version, and a fix goes into the next release; older versions are not patched.

## What the library promises

- **Query paths only read.** They take one `SELECT` or `WITH` statement over a read-only connection. Sorting, filtering and paging are written into the SQL by the library, with values bound, never pasted in. Pipelines and operations are the parts that change data: a pipeline runs only a definition a person approved, and an operation is code your own server defines and checks.
- **Credentials stay on the server.** A config names a secret; the server resolves it from its environment or your vault. A key never appears in a config committed to a repository, in a contract between processes or in the browser, and no component has a field for one.
- **No Surfaces UI server in production.** Every service the UI uses is an interface (`DataSource`, `Operations`, `AgentBackend` and the rest) that you implement on your own backend, with your own sign-in and access rules. The dev server is for development: it has no sign-in, so do not put it on a network you do not trust.

What is built, and what has and has not been run against real systems, is in [docs/status.md](docs/status.md).
