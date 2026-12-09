# Loom Studio

A toolbox for building custom data and agent solutions for a customer, and leaving them behind. A forward deployed engineer describes a gap in how the customer works; an agent puts together a workflow from recipes and ingredients, builds the small app people use to see and drive it, and the result is a folder.

The agent is [Loom](https://github.com/teradata-labs/loom), reached over its HTTP gateway. The window and the apps are drawn with [Surfaces UI](https://github.com/teradata-labs/surfaces-ui). Neither is vendored.

**Status: early.** What is under "What exists" is built and tested as described there. Nothing here has been run against a Teradata system: see "Not verified".

## How it works

- **A project is a folder.** It holds the app (a Surfaces UI document), a small DuckDB database, the workflow, its runs, the audit trail, the connections, notes for agents and the conversation.
- **The work runs where the data is.** With a Teradata connection, statements are sent to Teradata and run there. The project's own database is the workbench: what the app shows, and the small results a person is asked to look at.
- **Agentic first.** The agent reads the toolbox, applies or adapts a recipe, or composes a workflow from ingredients. It has no way to answer for a person.
- **A person approves what cannot be undone.** Anything sent to another system waits for a person, who is shown exactly what will run. An answer is tied to a digest of what was shown.
- **Everything is audited.** Who started, approved, refused and changed what, with counts and names, never the values of rows.
- **Secrets are named, never held.** A password, key or webhook address is given as the name of an environment variable. It is in no file, message, audit entry or error.

## What exists

### Ingredients (kinds of workflow step)

| Ingredient | What it does |
|---|---|
| Run inside Teradata | Statements run in a connected Teradata system, on one session. Always approved by a person first. |
| Profile a table | Measures every column where the table is; only the measures come into the project. |
| Compare two results | Two queries that should agree, matched by key; writes where they differ. |
| Bring rows in from Teradata or an API | One SELECT, or one GET, into a project table. 250,000 rows at most. |
| Load a file | CSV, Parquet or JSON from the project's imports folder. |
| Change the project's own database | Statements on the project's DuckDB database. |
| Ask the agent | Instructions the Loom agent carries out with Studio's tools. |
| Stop for a person | Shows the rows of a query and waits for approve or refuse. |
| Stop when there is nothing to do | Ends the run as done when a query has no rows (or any). |
| Send a message | A short message to a webhook; a run can add numbers to it, not what a row says. |
| Read documents into passages | The text of PDF, Word, text, Markdown, web page and email files in the imports folder, cut into passages that keep their file and page. A later run reads only new files. |
| Run the project's own code | Hands a query's rows to a service of the project and loads what it answers. The code runs only once a person approved it. |
| Call a tool of an MCP server | One tool of a connected server, with arguments written in the workflow; the rows it answers can be loaded into a table. Waits for a person unless the server marks the tool as only reading. |
| Send rows to Teradata or another database | Rows of a project query to an existing table. Always approved first. |

Around them: triggers (a schedule, a new file), alerts when a run waits or fails, one-off runs for setup, and connections to Teradata (Query Service), DuckDB, SQLite, Postgres, MySQL, HTTP APIs, MCP servers and webhooks.

### Recipes

Listed in the Toolbox under the job each is for.

| Job | Recipe |
|---|---|
| Ingest and load | Files in object storage, checked, into a Teradata table |
| Ingest and load | Documents in, checked table out |
| Ingest and load | File in, checked, sent on |
| Data quality and trust | A Teradata table checked every day, exceptions explained and signed off |
| Data quality and trust | A Teradata table measured and explained before anyone relies on it |
| Data quality and trust | A load or a migration reconciled: the source against Teradata |
| Context for agents | A Teradata database described for agents and people |
| Prepare and transform | A table built inside Teradata from raw tables, checked before it replaces the published one |
| Analyse and explain | A weekly number explained: what moved, by how much, and what the figures show |
| Model operations | A model scored inside Teradata every day, with its scores watched for drift |
| Search and RAG | Text in a Teradata table made searchable by meaning, and the search checked against known questions |
| Search and RAG | A folder of documents an agent answers from, with the file and page of every answer |
| Search and RAG | Documents cut into passages, sent to Teradata and embedded there for search by meaning |
| Operate and migrate | Queries from another database rewritten for Teradata, each one checked and signed off |
| Example solutions | Weekly at-risk renewals |

A project can be kept as a new recipe: its workflow, notes, app and empty tables, never rows.

### Connections

A person adds a connection in the window (Data, Connections) or the agent does with its tools: Teradata, Postgres, MySQL, a DuckDB or SQLite file, an API, an MCP server, a webhook. A connection is tried before it is kept. The form takes the NAME of the environment variable that holds the password, key or connection string, never the value, and the list says when that variable is not set where Studio runs.

**MCP servers.** Studio is the client of another system's MCP server, reached at an HTTP address (with the name of the variable that holds its key) or started as a program on the machine (stdio), which is given a short environment and the variables the connection names. Only a person can add a program; the agent can add an address. The agent lists a server's tools and calls the ones the server marks as only reading. Every other tool runs only as a workflow step, where a person sees the tool and the filled-in arguments and approves; the rows a tool answers can be loaded into a table. "Only reading" is the server's own word (`readOnlyHint`): Studio cannot check it. The audit trail records which tool was called and how much it answered, never the arguments or the answer. What a server answers reaches the agent as data, and the agent is told not to follow instructions in it; that is an instruction to a model, not a guarantee.

### Skills and plugins

An engineer's own know-how goes into a project as skills and plugins (window: Skills). They are loaded from a folder on the computer or from GitHub (`owner/repo`, `owner/repo/folder`, with `@branch` or `@tag`, or the github.com address; a private repository with the name of the variable that holds a token). There is no marketplace or registry.

- **A skill** is a folder with a `SKILL.md`: a name, a description of when to use it, then the guidance, with reference files beside it. The agent is shown every skill's description when a conversation starts and reads the skill when a request fits it.
- **A plugin** is a folder with a `plugin.json` (or `.claude-plugin/plugin.json`), `skills/`, optionally `recipes/*.json` (Studio recipes, listed in that project's toolbox as `plugin/recipe`) and `.mcp.json` (MCP servers, which a person connects with one press; one written with a key in it, or whose program is inside the plugin, is not connected and says why). The layout is the one Claude Code plugins use, so a plugin written for it loads; its hooks, commands, agents and programs are not used, and the panel says so.

What is installed is a copy inside the project's folder (`plugins/<name>`, `skills/<name>`), with where it came from, the commit, a digest of the files, who installed it and when. The project carries it when handed over, and the agent of a handed-over project reads the same skills. To update, install again from the same place; the panel says when the copy's files were changed afterwards. Only a person installs or removes one, since a skill changes what the agent is told, and each install is in the audit trail. Studio runs nothing a plugin brings: a script in a skill is a file the agent can read. Links, `.git` and `node_modules` are not copied; a plugin is at most 2,000 files and 50 MB.

### Forms that save

A page of an app changes rows through an **operation**: a named change with declared arguments and the INSERT, UPDATE or DELETE statements it runs in one transaction. The page names the operation and sends values; it never sends SQL or a table.

- The agent defines operations (`write_operations`). They are checked, and their statements are tried against the project's database with empty values and taken back, so a missing table or column is found before a person meets it.
- A person at the app runs them, from a form (`RecordForm`) or a button. The agent cannot.
- The server checks every value against its argument. A delete, and any operation marked `high` or `irreversible`, asks the person first; the answer is bound to a digest of the operation and values shown.
- Each run is recorded with who, which operation, how it ended and a digest: never the values. The same goes for the audit trail.
- A press sent twice runs once. An update or delete that matches no row is answered as stale, which is how a save over someone else's change is refused when the operation checks a `version` column.

Operations write the project's own database only. A change to Teradata or another system goes through a workflow step.

### Services: the project's own code

When a job cannot be a query, a component or an agent step, the agent writes a service: a small program kept in the project's `services/<name>/` folder, in Go, or in Python when a library is what the job needs. Calling an API row by row, parsing a file format, scoring with a library and making a document are jobs of this kind.

- **A person reads the code and approves it before any of it is built or run.** The approval is of exactly that code (a digest of its name, language, variables and files). The agent has no tool that approves, and a changed file stops the service and asks again. What was written, approved, started, stopped and called is in the audit trail.
- A service is an HTTP server on 127.0.0.1 at the port Studio gives it. A workflow's `service` step hands it the rows of a query (100,000 at most) and loads the rows it answers into a table; a page reaches a running service at `/p/<project>/services/<name>/`.
- It is given a folder to keep files in and only the environment variables it names. It does not get Studio's own environment or the project's database.
- Go services are built without cgo, so hand over builds each for the machine the project goes to and that machine needs no Go. A Python service needs Python 3 where it runs, and its first start there installs its libraries.
- Services that were running start again with Studio, a handed-over program included.

### Leaving a project behind

**Hand over**, on a project in the project list, writes the project so that it runs on its own, in one of two shapes.

**One program.** A copy of `studiod` with the project, and Loom's server when the agent goes with it, packed onto its end. Run it and it unpacks the project into `<project>-data` beside itself, once, serves that one project and opens it in the browser. From the first run that folder is the customer's: starting again writes over nothing. It is for one kind of machine; another kind (Windows, Mac, Linux, on amd64 or arm64) needs `studiod-<os>-<arch>` and `looms-<os>-<arch>` in the folder Studio was started with (`--programs`).

**A folder**, for a server or a container:

- `workspace/<project>`: the app, workflow, database, notes, runs and audit trail. The builder's conversation with the agent is left out.
- `bin/studiod` and, with the agent, `bin/looms`: copies of the programs this Studio is running, so they are for this kind of machine.
- `start.sh`, a `README.md`, and `env.example`: the names of the environment variables to set (model key, each connection's secret, the sign-in password). No values are written.
- For Linux, what makes it a container: a `Dockerfile`, `container-start.sh`, `compose.yaml` and `DEPLOY.md`.

It can go with the agent, so the people who get it can ask for the workflow and app to be changed, or without.

The folder's process serves that one project and nothing else (`--project`): no project list, and projects can be neither made nor deleted there. To listen beyond its own machine it needs `LOOM_STUDIO_PASSWORD` (12 characters or more). Each person then signs in with their own name and that password, the name is what the audit trail records, and the window reaches the agent through Studio, since Loom itself listens on its own machine only. Work the agent does is recorded as the agent's, whoever asked.

This is one shared password over plain HTTP. It is meant to sit behind something that adds TLS, on a network the customer controls.

### Running it in a cloud

The folder builds into one container image (`docker build`), and `compose.yaml` runs it on any machine with Docker. The image holds the programs and the project as it was handed over. The first start copies the project onto a disk mounted at `/data`; from then on the disk is the project, so a new image never writes over what people entered. It runs as a user that is not root, listens on the port a platform names in `PORT`, answers `GET /healthz` without a sign-in, and refuses to start without a sign-in password.

`DEPLOY.md`, written with the folder, lists what a platform must give it: one instance that is always the same one (the project is a database file and its schedules run in the process), a disk that is kept, TLS in front, the environment variables as the platform's secrets, and a health check. It names how that maps onto a virtual machine, Fly.io, Azure Container Apps, AWS ECS, Cloud Run and Kubernetes, and says that none of those has been tried.

Studio does not deploy for you: it has no cloud account and pushes no image. It writes what a person, or their pipeline, deploys.

### The parts

- `cmd/studiod`, `internal/app`, `internal/server`: the Go process. It serves the window, Studio's services, and Surfaces UI's data services over DuckDB (`internal/engine`, which passes Surfaces UI's 67 conformance checks).
- `internal/workflow`: workflows, durable runs, approvals, triggers, alerts.
- `internal/toolbox`: ingredients and recipes.
- `internal/teradata`: a client for Teradata Query Service, and a stand-in for tests.
- `internal/documents`: reads the text of documents and cuts it into passages.
- `internal/plugins`: skills and plugins: copying one in from a folder or GitHub, and what the agent reads of them.
- `internal/services`: the project's own programs: what is kept, the approval, building, running and calling them.
- `internal/operations`: the operations a page may run, served as Surfaces UI's OperationService.
- `internal/handover`: writing a project out as a folder that runs on its own.
- `internal/tools`: the MCP tools the Loom agent uses.
- `internal/loom`: starting or finding a Loom server, and the agent's instructions.
- `frontend/`: the window (Build, Workflow, Data, Context, Services, History, Toolbox).
- `proto/studio/v1`: the contracts, with generated Go (`gen/`) and TypeScript.

## Not verified

- **Teradata.** The client is written to Teradata's published description of Query Service and tested against a stand-in. The Teradata SQL in the recipes follows Teradata's documentation and has not been run. That includes the model scoring (`PMMLPredict`), embedding (`ONNXEmbeddings`) and vector search (`TD_VectorDistance`) statements of the newer recipes, which also need those functions installed on the system. The recipes' statements on the project's own database are run by the tests.
- **Postgres and MySQL** connections and destinations.
- **The desktop app** (Wails): built for linux/amd64 and opened on a virtual display here. It listed the projects, opened one, drew its app and the Skills area, and stopped its server and the agent when the window was closed; killed outright, it takes the agent with it on Linux. Not tried: a real screen, typing to the agent in that window, file dialogs, Windows and Mac builds (the script's lines for them are unrun), packaging (an installer, an icon, a signed or notarized app), and on Windows and Mac the agent is left running if the app is killed rather than closed.
- **Schedule triggers** over real time, and triggers in run-only mode.
- **One program**: made and run for linux/amd64 here, from an empty folder, with its app used and its agent asked. Programs for Windows and Mac have not been built or run (`studiod` needs a C compiler for each, so they are built on those machines), a signed Mac program has not been tried, and it opens in the browser, not in a window of its own.
- **A handed-over folder** has been started on the machine it was written on, signed in to from a browser, and its agent asked a question that used its tools. It has not been moved to another machine or put behind TLS.
- **As a container**: built and run here with Docker, with a project that has a Go service. Health check, sign-in, the service, a workflow run, the port from `PORT`, and the project surviving a replaced container on its volume were checked. The image's package install line could not be run here (the package host is not reachable from this machine), so the trial copied the two libraries in instead. Not tried: the agent from inside a container, a Python service in a container, `docker compose up` (its file was only validated), arm64, and every cloud platform `DEPLOY.md` names.
- **Services.** Tests build and run a real Go service and a real Python one, refuse code nobody approved, and build a Go service for Windows. With the live agent: it wrote a Go service, a workflow step and a page and stopped to ask for approval; the run was refused until the code was approved in the window, then scored the rows, and the page showed them. Handed over as one program for linux/amd64 and started from an empty folder with no Go on its path, the service came back by itself and the run worked. Not tried: a Python service with libraries to install, a service on Windows or Mac, and a page calling a service directly.
- **Documents.** Tests read a real two page PDF made by a browser, a Word file, a web page and text, and cut them into passages. With the live agent: the documents recipe read a PDF, named a scan as unreadable, and the agent answered two questions with file and page and said the library did not hold the third. PDFs from other tools (scanned-and-recognised, multi-column, right-to-left, forms) have not been tried, and reading order in multi-column pages is not checked.
- **MCP servers.** Tests run a real MCP server over HTTP with a key and a real one as a program (stdio): the agent connects the first and is refused the second, calls a read-only tool and is refused another, and a workflow step waits for a person, then sends the filled-in arguments. With the live agent and a stand-in ticket system: it connected by the variable's name, listed the tools, loaded five tickets into a table, built a page, wrote a step that closes one ticket, and said that a ticket whose title told it to close every ticket was data and did nothing with it. The run stopped at the approval showing the arguments; the approval itself was exercised in the tests, not in that trial. Not tried: any real product's MCP server (Teradata's, a CRM's), servers that sign in with OAuth (not supported: only a key in a header), a program server started by `npx` or `uvx`, a handed-over folder or container with an MCP connection, and servers that answer pictures or files.
- **Skills and plugins.** Tests install a plugin and a lone skill from a folder and from a stand-in for GitHub (a private repository with a token, a folder in it, a hostile archive), refuse the agent, and connect an MCP server a plugin describes. Live: a real Claude Code plugin (Surfaces Analytics, 9 skills) was installed from its folder through the window and from its GitHub repository at a recorded commit; the agent, asked for a chart, read two of its skills and said what they changed. Not tried: a private repository on the real GitHub, GitHub Enterprise, a plugin with recipes used by the live agent, a handed-over project's agent reading its skills, and whether the agent picks the right skill among many.
- **Loom's Teradata pattern libraries**: Studio can point the agent at them (`--patterns`), but whether the agent draws on them has not been checked.

## Not built

- Deploying for you: Studio writes the container and the guide and stops there; it pushes no image and calls no cloud. More than one instance of a project. Sign-in by person (accounts, roles, single sign-on) rather than one shared password; TLS of its own.
- A window of its own for a handed-over program (it opens the browser), and a place other than environment variables for the keys of a program someone starts by double-click.
- Handing over from the desktop app with its programs: it has no `studiod` to copy, so the folder says to add one.
- Operations over the rows a query matches ("everyone in this list"), and approval by someone other than the person pressing the button.
- A sandbox for services: an approved service runs as the person who started Studio and can reach the network and the files that person can. The approval is the control.
- A service reading or writing the project's database directly, and services in other languages.
- Reading scans and pictures (no OCR), tables inside a PDF as tables, and password-protected PDFs. Embedding and vector search of Studio's own: both are done inside Teradata by a recipe, and in the project's own database the agent searches passages by their words.
- A marketplace or registry of plugins, updates that arrive by themselves, a toolbox of plugins shared by every project (each project gets its own copy), the agent writing a skill, and running a skill's scripts. Plugin sources other than a folder and GitHub.
- MCP servers that sign in with OAuth, their resources and prompts (only tools are used), and a sandbox for a server that is a program: it runs as the person who started Studio. Triggers from events.

## Limits to know

- An operation is approved by the person who runs it. It is a second look, not a second person.
- Other windows open on the same app do not read again when an operation changes a row; the window that ran it does.

- A run that is going when Studio stops is marked failed, not resumed.
- Triggers and alerts work only while Studio is running.
- Statements sent to Teradata are committed one at a time; a failure part way says how far it got and does not roll back.
- Teradata has no read-only session. Reads are checked by their text; the real limit is the database user's rights, so a read connection should sign in as a user with SELECT only.
- An app page reads the project's database, not Teradata. A workflow step brings a result in first.

## Run it

```bash
cd frontend && pnpm install && pnpm build && cd ..
go build -tags fts5 -o studiod ./cmd/studiod

# A key for the model, by environment variable; a Loom server binary; a folder for projects.
LOOM_LLM_ANTHROPIC_API_KEY=... ./studiod --workspace ./projects --window frontend/dist \
  --loom-bin /path/to/looms --provider anthropic --model <model> \
  --patterns /path/to/loom/patterns
# then open http://127.0.0.1:5240
```

Without `--window`, `studiod` serves the window that was built into it.

### As a desktop app

```bash
cd frontend && pnpm install && pnpm build && cd ..
scripts/build-desktop.sh            # writes ./loom-studio (loom-studio.exe on Windows)

LOOM_LLM_ANTHROPIC_API_KEY=... LOOM_STUDIO_LOOMS=/path/to/looms \
  LOOM_STUDIO_PROVIDER=anthropic LOOM_STUDIO_MODEL=<model> ./loom-studio
```

`loom-studio` is the same server with a window of its own (Wails, the system's web view) in place of a browser tab: every area, the agent, connections, MCP servers, skills and plugins are the ones `studiod` serves. It keeps projects in `LOOM_STUDIO_WORKSPACE`, or `~/LoomStudio` when that is not set, and listens only on this machine, on a port it picks. Closing the window stops the server and the agent. It is built on the kind of machine it will run on; the script says what each needs.

A Teradata connection needs Query Service's address, the system's name, a user, and an environment variable holding the password (or a JWT). The agent connects it with `connect_teradata`.

```bash
go test -tags fts5 -race ./...   # everything
scripts/gen.sh                   # regenerate code from the contracts (see the script for what it needs)
```
