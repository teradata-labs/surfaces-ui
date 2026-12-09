// Package tools is what an agent may do to a project, offered as an MCP
// server. Loom (or any agent that speaks MCP) is pointed at it. Every tool
// names the project it acts on, and goes through the runtime, so what an
// agent changes is checked, recorded and announced like any other change.
package tools

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/teradata-labs/loom-studio/internal/agentfiles"
	"github.com/teradata-labs/loom-studio/internal/operations"
	"github.com/teradata-labs/loom-studio/internal/plugins"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/services"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/toolbox"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// MaxQueryRows is the most rows the query tool returns.
const MaxQueryRows = 50

// ImportsDir is the folder of a project that files to load are read from.
const ImportsDir = project.ImportsDir

// Options configure the tools.
type Options struct {
	Version string
	// Getenv reads a secret by name. Defaults to os.Getenv.
	Getenv func(string) string
	// Workflows and Toolbox add the tools for repeatable work and recipes; nil leaves them out.
	Workflows *workflow.Manager
	Toolbox   *toolbox.Toolbox
	// Services adds the tools for the project's own programs; nil leaves them out.
	Services *services.Supervisor
	// Plugins adds the skills a project carries; nil leaves them out.
	Plugins *plugins.Manager
}

// Handler is the MCP server over streamable HTTP, to mount at a path such as /mcp.
func Handler(rt *studio.Runtime, opts Options) http.Handler {
	server := NewServer(rt, opts)
	return mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, nil)
}

type operationsOut struct {
	Kept       bool                    `json:"kept,omitempty"`
	Operations []operations.Definition `json:"operations"`
}

type writeOperationsIn struct {
	Project    string                  `json:"project" jsonschema:"the project id"`
	Operations []operations.Definition `json:"operations" jsonschema:"every operation of the project"`
}

type projectIn struct {
	Project string `json:"project" jsonschema:"the project id, as the conversation gives it"`
}

type contextOut struct {
	Notes  string         `json:"notes"`
	Tables []studio.Table `json:"tables"`
	// Skills are the guidance the project carries: read one with read_skill when its description fits the job.
	Skills []skillOut `json:"skills,omitempty"`
}

type skillOut struct {
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Plugin      string   `json:"plugin,omitempty"`
	Files       []string `json:"files,omitempty"`
}

type skillsOut struct {
	Skills []skillOut `json:"skills"`
}

type readSkillIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	Skill   string `json:"skill" jsonschema:"the skill's name, as read_context or list_skills gives it"`
	File    string `json:"file,omitempty" jsonschema:"another file of the skill's folder, by the path list_skills gives; leave out for the skill's guidance itself"`
}

type readSkillOut struct {
	Text      string `json:"text"`
	Truncated bool   `json:"truncated,omitempty"`
}

func skillsOf(m *plugins.Manager, id string) ([]skillOut, error) {
	out := []skillOut{}
	if m == nil {
		return out, nil
	}
	list, err := m.Skills(id)
	if err != nil {
		return out, err
	}
	for _, s := range list {
		out = append(out, skillOut{Name: s.GetName(), Description: s.GetDescription(), Plugin: s.GetPlugin(), Files: s.GetFiles()})
	}
	return out, nil
}

type saveContextIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	Notes   string `json:"notes" jsonschema:"the whole notes in Markdown: what the app is for, what its words mean, rules to keep. It replaces what is there, so send everything worth keeping"`
}

type tablesOut struct {
	Tables []studio.Table `json:"tables"`
}

type describeIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	Table   string `json:"table" jsonschema:"a table name; schema.table or catalog.schema.table for an attached database"`
}

type queryIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	SQL     string `json:"sql" jsonschema:"one read-only SELECT statement in DuckDB SQL"`
}

type queryOut struct {
	Columns   []string `json:"columns"`
	Rows      [][]any  `json:"rows"`
	Truncated bool     `json:"truncated" jsonschema:"true when there were more rows than are returned"`
}

type changeIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	SQL     string `json:"sql" jsonschema:"one or more DuckDB statements separated by semicolons: CREATE TABLE, ALTER TABLE, CREATE VIEW, INSERT, UPDATE, DELETE"`
}

type summaryOut struct {
	Summary string `json:"summary"`
}

type importIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	File    string `json:"file" jsonschema:"a file name in the project's imports folder: .csv, .parquet or .json"`
	Table   string `json:"table" jsonschema:"the table to make from it"`
}

type importOut struct {
	Table string `json:"table"`
	Rows  int64  `json:"rows"`
}

type attachIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	Name    string `json:"name" jsonschema:"what to call the attached database in SQL; letters, digits and underscores"`
	Kind    string `json:"kind" jsonschema:"duckdb, sqlite, postgres or mysql"`
	File    string `json:"file,omitempty" jsonschema:"for duckdb and sqlite: a file name in the project's imports folder"`
	Secret  string `json:"secret,omitempty" jsonschema:"for postgres and mysql: the NAME of the environment variable that holds the connection string. Never the connection string itself"`
	Write   bool   `json:"write,omitempty" jsonschema:"attach so that it can be changed. Leave out to attach read-only"`
}

type detachIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	Name    string `json:"name" jsonschema:"the attached database to remove"`
}

type appOut struct {
	Version uint32         `json:"version"`
	App     map[string]any `json:"app"`
}

type writeAppIn struct {
	Project string         `json:"project" jsonschema:"the project id"`
	App     map[string]any `json:"app" jsonschema:"the whole app document, as the system prompt describes"`
	Note    string         `json:"note,omitempty" jsonschema:"what this version changes, in a few words, for the history"`
}

type writeAppOut struct {
	Kept    bool     `json:"kept"`
	Version uint32   `json:"version"`
	Routes  []string `json:"routes"`
}

type docsIn struct {
	Names []string `json:"names" jsonschema:"component names, as the system prompt lists them"`
}

type docsOut struct {
	Docs string `json:"docs"`
}

var identifier = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,62}$`)

func importPath(store *project.Store, id, file string) (string, error) {
	return store.ImportPath(id, file)
}

// NewServer makes the MCP server.
func NewServer(rt *studio.Runtime, opts Options) *mcp.Server {
	if opts.Getenv != nil {
		rt.Getenv = opts.Getenv
	}
	server := mcp.NewServer(&mcp.Implementation{Name: "loom-studio", Version: opts.Version}, nil)
	readOnly := &mcp.ToolAnnotations{ReadOnlyHint: true}

	mcp.AddTool(server, &mcp.Tool{Name: "read_context", Annotations: readOnly,
		Description: "The project's notes for agents (what the app is for, what its words mean, rules to keep) and its tables with their columns. Call it first in every conversation, before changing anything."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in projectIn) (*mcp.CallToolResult, contextOut, error) {
			notes, err := rt.Store.Context(in.Project)
			if err != nil {
				return nil, contextOut{}, err
			}
			p, err := rt.Project(in.Project)
			if err != nil {
				return nil, contextOut{}, err
			}
			tables, err := p.DB.Tables(ctx)
			if err != nil {
				return nil, contextOut{}, err
			}
			out := contextOut{Notes: notes, Tables: orEmpty(tables)}
			if skills, err := skillsOf(opts.Plugins, in.Project); err == nil {
				for i := range skills {
					skills[i].Files = nil
				}
				out.Skills = skills
			}
			return nil, out, nil
		})

	if opts.Plugins != nil {
		mcp.AddTool(server, &mcp.Tool{Name: "list_skills", Annotations: readOnly,
			Description: "The skills the project carries: guidance its engineer installed for particular kinds of job, each with when to use it and the other files in its folder. A person installs and removes them, in the window under Skills."},
			func(_ context.Context, _ *mcp.CallToolRequest, in projectIn) (*mcp.CallToolResult, skillsOut, error) {
				skills, err := skillsOf(opts.Plugins, in.Project)
				return nil, skillsOut{Skills: skills}, err
			})

		mcp.AddTool(server, &mcp.Tool{Name: "read_skill", Annotations: readOnly,
			Description: "A skill's guidance, or with `file` another text file of its folder (a reference, a template, a script to read). Read a skill before doing the job its description fits, and follow it. Scripts in a skill are not run by Studio."},
			func(_ context.Context, _ *mcp.CallToolRequest, in readSkillIn) (*mcp.CallToolResult, readSkillOut, error) {
				text, more, err := opts.Plugins.ReadSkill(in.Project, in.Skill, in.File)
				return nil, readSkillOut{Text: text, Truncated: more}, err
			})
	}

	mcp.AddTool(server, &mcp.Tool{Name: "save_context",
		Description: "Replaces the project's notes for agents. Use it when the person says what a word means, states a rule, or says who the app is for, so the next conversation starts knowing it. Read the notes first and send the whole text."},
		func(_ context.Context, _ *mcp.CallToolRequest, in saveContextIn) (*mcp.CallToolResult, summaryOut, error) {
			if strings.TrimSpace(in.Notes) == "" {
				return nil, summaryOut{}, errors.New("the notes are empty; send the whole text to keep")
			}
			if err := rt.SaveContext(in.Project, in.Notes); err != nil {
				return nil, summaryOut{}, err
			}
			return nil, summaryOut{Summary: "The notes were saved."}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "list_tables", Annotations: readOnly,
		Description: "The tables and views of the project's database and of any database attached to it, with columns and types. Never row values."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in projectIn) (*mcp.CallToolResult, tablesOut, error) {
			p, err := rt.Project(in.Project)
			if err != nil {
				return nil, tablesOut{}, err
			}
			tables, err := p.DB.Tables(ctx)
			if err != nil {
				return nil, tablesOut{}, err
			}
			return nil, tablesOut{Tables: orEmpty(tables)}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "describe_table", Annotations: readOnly,
		Description: "One table's columns, types, keys and row count."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in describeIn) (*mcp.CallToolResult, *studio.Table, error) {
			p, err := rt.Project(in.Project)
			if err != nil {
				return nil, nil, err
			}
			table, err := p.DB.Describe(ctx, in.Table)
			if err != nil {
				return nil, nil, err
			}
			return nil, table, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "query", Annotations: readOnly,
		Description: fmt.Sprintf("Runs one read-only SELECT and returns at most %d rows. Use it to check a query before putting it in the app, and to look at what a column holds.", MaxQueryRows)},
		func(ctx context.Context, _ *mcp.CallToolRequest, in queryIn) (*mcp.CallToolResult, queryOut, error) {
			p, err := rt.Project(in.Project)
			if err != nil {
				return nil, queryOut{}, err
			}
			columns, rows, truncated, err := p.DB.Select(ctx, in.SQL, MaxQueryRows)
			if err != nil {
				return nil, queryOut{}, err
			}
			if rows == nil {
				rows = [][]any{}
			}
			return nil, queryOut{Columns: columns, Rows: rows, Truncated: truncated}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "change_database",
		Description: "Changes the project's own database: makes and alters tables and views, and adds, changes and removes rows. Every call is recorded in the project so the database can be built again. It cannot attach databases or read files; use attach_database and import_file."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in changeIn) (*mcp.CallToolResult, summaryOut, error) {
			summary, err := rt.ChangeDatabase(studio.WithActor(ctx, "agent"), in.Project, in.SQL)
			if err != nil {
				return nil, summaryOut{}, err
			}
			return nil, summaryOut{Summary: summary}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "import_file",
		Description: "Loads a CSV, Parquet or JSON file from the project's imports folder into a new table. The person puts files there."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in importIn) (*mcp.CallToolResult, importOut, error) {
			if !identifier.MatchString(in.Table) {
				return nil, importOut{}, fmt.Errorf("%q is not a table name: use letters, digits and underscores", in.Table)
			}
			path, err := importPath(rt.Store, in.Project, in.File)
			if err != nil {
				return nil, importOut{}, err
			}
			p, err := rt.Project(in.Project)
			if err != nil {
				return nil, importOut{}, err
			}
			rows, err := p.DB.ImportFile(ctx, path, in.Table)
			if err != nil {
				return nil, importOut{}, err
			}
			summary := fmt.Sprintf("loaded %d rows into %s from %s", rows, in.Table, in.File)
			// Recorded as a note, not as SQL that runs: building the database again needs the file.
			if _, err := rt.Store.AppendChange(in.Project, summary, fmt.Sprintf("-- import_file: %s/%s into %s", ImportsDir, in.File, in.Table)); err != nil {
				return nil, importOut{}, err
			}
			rt.DataChanged(p, summary)
			return nil, importOut{Table: in.Table, Rows: rows}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "attach_database",
		Description: "Attaches another database beside the project's own, read-only unless asked otherwise, so its tables can be queried as name.schema.table. The connection is kept with the project and made again each time it is opened. Pass write: true only for a database a workflow's copy step sends rows to. A Postgres or MySQL connection string is never given here: name the environment variable that holds it."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in attachIn) (*mcp.CallToolResult, summaryOut, error) {
			summary, err := rt.Connect(studio.WithActor(ctx, "agent"), in.Project, studio.Connection{Name: in.Name, Kind: in.Kind, File: in.File, Secret: in.Secret, Write: in.Write})
			if err != nil {
				return nil, summaryOut{}, err
			}
			return nil, summaryOut{Summary: summary}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "detach_database",
		Description: "Removes a database that attach_database added. The database itself is not changed."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in detachIn) (*mcp.CallToolResult, summaryOut, error) {
			summary, err := rt.Disconnect(studio.WithActor(ctx, "agent"), in.Project, in.Name)
			if err != nil {
				return nil, summaryOut{}, err
			}
			return nil, summaryOut{Summary: summary}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "read_app", Annotations: readOnly,
		Description: "The app document in use and its version. Read it before changing the app, and send back the whole document with the change made."},
		func(_ context.Context, _ *mcp.CallToolRequest, in projectIn) (*mcp.CallToolResult, appOut, error) {
			m, err := rt.Store.Get(in.Project)
			if err != nil {
				return nil, appOut{}, err
			}
			doc, err := rt.Store.App(in.Project)
			if err != nil {
				return nil, appOut{}, err
			}
			var app map[string]any
			if err := json.Unmarshal(doc, &app); err != nil {
				return nil, appOut{}, err
			}
			return nil, appOut{Version: m.AppVersion, App: app}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "write_app",
		Description: "Sends the whole app document: its pages on routes, its shared state and its navigation. It is checked against the catalog and the data; if there are problems, fix every one and send the whole app again. A kept app is shown to the person at once."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in writeAppIn) (*mcp.CallToolResult, writeAppOut, error) {
			if len(in.App) == 0 {
				return nil, writeAppOut{}, errors.New("send the app as `app`: one JSON object")
			}
			doc, err := json.Marshal(in.App)
			if err != nil {
				return nil, writeAppOut{}, err
			}
			v, err := rt.WriteApp(ctx, in.Project, string(doc), in.Note)
			if err != nil {
				return nil, writeAppOut{}, err
			}
			return nil, writeAppOut{Kept: true, Version: v.Version, Routes: routes(in.App)}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "list_operations", Annotations: readOnly,
		Description: "The project's operations: the named changes a page of the app may make to rows. Read them before changing them, and before writing a page that runs one."},
		func(_ context.Context, _ *mcp.CallToolRequest, in projectIn) (*mcp.CallToolResult, operationsOut, error) {
			dir, err := rt.Store.Dir(in.Project)
			if err != nil {
				return nil, operationsOut{}, err
			}
			list, err := operations.Read(dir)
			if list == nil {
				list = []operations.Definition{}
			}
			return nil, operationsOut{Operations: list}, err
		})

	mcp.AddTool(server, &mcp.Tool{Name: "write_operations",
		Description: "Replaces the project's operations: send every operation, the ones that stay included. An operation is how a page saves, changes or deletes a row of the project's own database: the page names it and sends values, never SQL. Each has id, title (the button's words), description (what it does, for the person asked to approve), effect (create, update or delete), table (what it changes), args and statements. An arg has name, label, type (text, number, integer, boolean, date, datetime or choice), and optionally required, options (for a choice), min, max, maxLength, pattern, help. Statements are one INSERT, UPDATE or DELETE each, run together in one transaction, with a value written :name: an arg, or :actor (who ran it), :now (when, UTC) or :new_id (an id made for the run; the operation then answers with it as `id`). An UPDATE or DELETE needs a WHERE with a value. risk is low (runs on a press), high (the person approves each run) or irreversible; left out it is low for create and update and high for delete. reasonRequired makes the approver say why. For a form that edits a record, take the key and a `version` arg, add `AND version = :version` to the WHERE and set version = version + 1, so a save over someone else's change is refused. The statements are tried against the database with empty values and taken back; a missing table or column is reported and nothing is kept. Only a person at the app runs an operation; you cannot. After this, list each operation the app uses in the app document's `operations` and send the app with write_app."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in writeOperationsIn) (*mcp.CallToolResult, operationsOut, error) {
			if err := operations.Save(studio.WithActor(ctx, "agent"), rt, in.Project, in.Operations); err != nil {
				return nil, operationsOut{}, err
			}
			return nil, operationsOut{Kept: true, Operations: in.Operations}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "component_docs", Annotations: readOnly,
		Description: "The props, notes and an example of catalog components the system prompt lists under \"More components\". Call it before using one of them; ask for several at once."},
		func(_ context.Context, _ *mcp.CallToolRequest, in docsIn) (*mcp.CallToolResult, docsOut, error) {
			if len(in.Names) == 0 {
				return nil, docsOut{}, errors.New("name one or more components")
			}
			return nil, docsOut{Docs: agentfiles.ComponentDocs(in.Names)}, nil
		})

	if opts.Workflows != nil {
		addWorkflowTools(server, rt, opts)
	}
	if opts.Services != nil {
		addServiceTools(server, opts.Services)
	}
	return server
}

func orEmpty(tables []studio.Table) []studio.Table {
	if tables == nil {
		return []studio.Table{}
	}
	return tables
}

// routes lists the routes of an app document's pages.
func routes(app map[string]any) []string {
	out := []string{}
	pages, _ := app["pages"].([]any)
	for _, page := range pages {
		if object, ok := page.(map[string]any); ok {
			if route, ok := object["route"].(string); ok {
				out = append(out, route)
			}
		}
	}
	return out
}
