// Package toolbox is what a project is put together from: ingredients, the
// kinds of step a workflow can hold, and recipes, known combinations of
// them for a kind of problem. Recipes that come with Studio are in this
// package; those a person keeps are files in the workspace's toolbox
// folder, so they go from one customer's project to the next.
package toolbox

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

//go:embed recipes/*.json
var builtIn embed.FS

// Dir is the folder of the workspace that kept recipes are in. Its name
// starts with a dot so that it is never taken for a project.
const Dir = ".toolbox"

// Ingredients are the kinds of step this Studio can run.
func Ingredients() []*studiov1.Ingredient {
	return []*studiov1.Ingredient{
		{Id: "teradata", Title: "Run inside Teradata", ChangesData: true,
			Description: "Sends statements to a Teradata system the project is connected to and runs them there, one after another on one session. The data never leaves Teradata. A person is always shown the statements and the system, and approves, before they run.",
			UseFor:      "The heavy work, where the data already is: loading files from object storage (READ_NOS), building and merging tables, data quality checks, ClearScape Analytics functions, embeddings and vector search."},
		{Id: "profile", Title: "Profile a table",
			Description: "Measures every column of one table where the table is, in Teradata or in the project: rows, empty values, different values, the smallest and largest number or date, the shortest and longest text. Only the measures come into the project, one row for each column; no value of a text column does.",
			UseFor:      "The first look at a table nobody has described: before writing rules, before loading it somewhere, before trusting it."},
		{Id: "compare", Title: "Compare two results",
			Description: "Runs two queries that should agree, each in Teradata or on the project's database and the databases attached to it, matches their rows by key and writes where they do not agree: a key only one side has, a column whose values differ. No rows written means they agree.",
			UseFor:      "Reconciling a load or a migration (counts and totals by day, source against target), checking a rewritten query against the old one, watching a number that two systems both report."},
		{Id: "import", Title: "Load a file", ChangesData: true,
			Description: "Loads a CSV, Parquet or JSON file from the project's imports folder into a table, replacing its rows or adding to them.",
			UseFor:      "Data that arrives as a file each time: an export, a drop from another system."},
		{Id: "fetch", Title: "Bring rows in from Teradata or an API", ChangesData: true,
			Description: "Runs one SELECT in a connected Teradata system, or makes one read-only call to a connected API, and loads the rows into a table of the project, replacing its rows or adding to them. At most 250,000 rows: bring out a result, not a table. Passwords and keys are added by Studio and are never seen by the agent.",
			UseFor:      "The small result a person or the agent needs to look at: exceptions, a summary, a sample, the rows to review. Or data that lives in a system with an API: a CRM, a ticketing system."},
		{Id: "sql", Title: "Change the project's own database", ChangesData: true,
			Description: "Runs statements on the project's own small database, which holds what the app shows and what a run is working on: build a table from others, clean, mark rows.",
			UseFor:      "Transforms that are the same every run and need no judgement."},
		{Id: "agent", Title: "Ask the agent", ChangesData: true,
			Description: "Gives the agent instructions. It works with Studio's tools on the project and what it did is kept with the run.",
			UseFor:      "Work that needs reading or judgement: pulling fields out of documents, matching records that do not match exactly, sorting exceptions."},
		{Id: "review", Title: "Stop for a person",
			Description: "Stops the run, shows a person the rows of a query and goes on only if they approve.",
			UseFor:      "Before anything is accepted, sent on or written to another system."},
		{Id: "gate", Title: "Stop when there is nothing to do",
			Description: "Runs a query on the project's database and ends the run there, as done, when it has no rows (or when it has any). The steps after it are skipped and nobody is asked anything.",
			UseFor:      "Work that runs on a schedule and usually finds nothing: no exceptions today, no new files, no differences. A person is only stopped when there is something to look at."},
		{Id: "notify", Title: "Send a message",
			Description: "Sends a short message to a webhook the project is connected to: a Slack or Teams channel, or anything that takes a text. The message is written in the workflow; a run can add only numbers to it, so what a row says does not leave the project. A workflow can also send one by itself whenever a run waits for a person or fails.",
			UseFor:      "Telling the people who have to act: something is waiting for them, a check found exceptions, a load finished."},
		{Id: "passages", Title: "Read documents into passages", ChangesData: true,
			Description: "Reads the text of the documents in the imports folder (PDF, Word, text, Markdown, web pages, email) and loads it into a table cut into passages, each with its file and page. Run again, it reads only the documents that are new. A scan has no text in it and is counted, not read.",
			UseFor:      "The start of search and of answering from documents: policies, contracts, manuals, reports. The passages are then embedded where the data is, or read by the agent."},
		{Id: "service", Title: "Run the project's own code", ChangesData: true,
			Description: "Hands the rows of a query to a service of the project, a small program in Go or Python that the agent wrote and a person read and approved, and loads the rows it answers into a table. The code runs on the machine Studio runs on.",
			UseFor:      "What a query and an agent cannot do the same way every time: calling an API row by row, parsing a file format, scoring with a library, making a document."},
		{Id: "mcp", Title: "Call a tool of an MCP server", ChangesData: true,
			Description: "Calls one tool of an MCP server the project is connected to, with arguments written in the workflow, and loads the rows it answers into a table when the step names one. A tool the server does not mark as only reading waits for a person, who sees the tool and its arguments.",
			UseFor:      "Systems that are reached through their own MCP server: a ticket system, a CRM, a catalog, a company's own tools. Reading from them, or acting in them once a person has approved."},
		{Id: "copy", Title: "Send rows to Teradata or another database", ChangesData: true,
			Description: "Writes the rows of a query on the project's database to a table in Teradata (which must already be there; at most 250,000 rows, sent in batches) or in another connected database: a DuckDB or SQLite file, Postgres or MySQL. A person is always shown the rows and where they go, and approves, before it runs.",
			UseFor:      "The end of a workflow: checked rows going to the system that needs them."},
	}
}

// Toolbox is the recipes of a workspace.
type Toolbox struct {
	rt        *studio.Runtime
	workflows *workflow.Manager
	plugins   Plugins
}

// Plugins is where the recipes a project's plugins bring are read from.
type Plugins interface {
	// Recipes returns them whole, each with its id and the plugin it came in.
	Recipes(projectID string) ([]*studiov1.Recipe, error)
}

// SetPlugins adds the recipes of each project's plugins to what that project is offered.
func (t *Toolbox) SetPlugins(p Plugins) { t.plugins = p }

// New makes the toolbox of a runtime's workspace.
func New(rt *studio.Runtime, workflows *workflow.Manager) *Toolbox {
	return &Toolbox{rt: rt, workflows: workflows}
}

func (t *Toolbox) kept() string { return filepath.Join(t.rt.Store.Root(), Dir) }

func read(raw []byte, name string) (*studiov1.Recipe, error) {
	r := &studiov1.Recipe{}
	if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(raw, r); err != nil {
		return nil, fmt.Errorf("the recipe %s cannot be read: %w", name, err)
	}
	return r, nil
}

// Jobs are the kinds of work recipes are listed under, in the order a
// data project usually meets them. A recipe that names another job is
// listed after these, and one that names none comes last.
func Jobs() []string {
	return []string{"Ingest and load", "Data quality and trust", "Context for agents", "Prepare and transform", "Analyse and explain", "Model operations", "Search and RAG", "Operate and migrate", "Example solutions"}
}

func jobOrder(job string) int {
	jobs := Jobs()
	for i, j := range jobs {
		if j == job {
			return i
		}
	}
	if job == "" {
		return len(jobs) + 1
	}
	return len(jobs)
}

// inTeradata says whether a workflow sends work to Teradata or reads from it.
func inTeradata(w *studiov1.Workflow) bool {
	for _, s := range w.GetSteps() {
		if s.GetSql().GetConnection() != "" || s.GetFetch().GetSql() != "" || s.GetProfile().GetConnection() != "" ||
			s.GetCompare().GetLeft().GetConnection() != "" || s.GetCompare().GetRight().GetConnection() != "" {
			return true
		}
	}
	return false
}

func uses(w *studiov1.Workflow) []string {
	seen := map[string]bool{}
	var out []string
	for _, s := range w.GetSteps() {
		var id string
		switch s.GetKind().(type) {
		case *studiov1.Step_Import:
			id = "import"
		case *studiov1.Step_Sql:
			id = "sql"
			if s.GetSql().GetConnection() != "" {
				id = "teradata"
			}
		case *studiov1.Step_Agent:
			id = "agent"
		case *studiov1.Step_Review:
			id = "review"
		case *studiov1.Step_Copy:
			id = "copy"
		case *studiov1.Step_Fetch:
			id = "fetch"
		case *studiov1.Step_Gate:
			id = "gate"
		case *studiov1.Step_Notify:
			id = "notify"
		case *studiov1.Step_Service:
			id = "service"
		case *studiov1.Step_Passages:
			id = "passages"
		case *studiov1.Step_Mcp:
			id = "mcp"
		case *studiov1.Step_Profile:
			id = "profile"
		case *studiov1.Step_Compare:
			id = "compare"
		}
		if id != "" && !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

// all reads every recipe: Studio's, the workspace's and, with a project, those of the project's plugins.
func (t *Toolbox) all(projectID string) ([]*studiov1.Recipe, error) {
	var out []*studiov1.Recipe
	load := func(files fs.FS, dir string, saved bool) error {
		entries, err := fs.ReadDir(files, dir)
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		for _, e := range entries {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
				continue
			}
			raw, err := fs.ReadFile(files, dir+"/"+e.Name())
			if err != nil {
				return err
			}
			r, err := read(raw, e.Name())
			if err != nil {
				return err
			}
			r.Id, r.SavedHere, r.Ingredients = strings.TrimSuffix(e.Name(), ".json"), saved, uses(r.GetWorkflow())
			out = append(out, r)
		}
		return nil
	}
	if err := load(builtIn, "recipes", false); err != nil {
		return nil, err
	}
	if err := load(os.DirFS(t.rt.Store.Root()), Dir, true); err != nil {
		return nil, err
	}
	if t.plugins != nil && projectID != "" {
		brought, err := t.plugins.Recipes(projectID)
		if err != nil {
			return nil, err
		}
		for _, r := range brought {
			r.Ingredients = uses(r.GetWorkflow())
			out = append(out, r)
		}
	}
	// Listed by the job each is for, in the order of Jobs; within a job, those whose work is done in Teradata
	// first, since that is where most of a customer's data is.
	sort.SliceStable(out, func(i, j int) bool {
		if a, b := jobOrder(out[i].GetJob()), jobOrder(out[j].GetJob()); a != b {
			return a < b
		}
		if a, b := inTeradata(out[i].GetWorkflow()), inTeradata(out[j].GetWorkflow()); a != b {
			return a
		}
		return out[i].GetTitle() < out[j].GetTitle()
	})
	return out, nil
}

// Recipes lists every recipe without what it would put in a project. With a project, the recipes its plugins
// bring are among them.
func (t *Toolbox) Recipes(projectID string) ([]*studiov1.Recipe, error) {
	all, err := t.all(projectID)
	if err != nil {
		return nil, err
	}
	for i, r := range all {
		all[i] = &studiov1.Recipe{Id: r.GetId(), Title: r.GetTitle(), Problem: r.GetProblem(), Ingredients: r.GetIngredients(), SavedHere: r.GetSavedHere(), Job: r.GetJob(), Plugin: r.GetPlugin()}
	}
	return all, nil
}

// Recipe returns one recipe whole. One kept in the workspace is found before one of the same id that came with Studio.
func (t *Toolbox) Recipe(projectID, id string) (*studiov1.Recipe, error) {
	all, err := t.all(projectID)
	if err != nil {
		return nil, err
	}
	var found *studiov1.Recipe
	for _, r := range all {
		if r.GetId() == id && (found == nil || r.GetSavedHere()) {
			found = r
		}
	}
	if found == nil {
		return nil, fmt.Errorf("there is no recipe %q", id)
	}
	return found, nil
}

// Apply puts a recipe into a project: its tables, its workflow, its notes
// when the project has none, and its app when it has one. The app is
// checked by a window when one is open, as any app is.
func (t *Toolbox) Apply(ctx context.Context, projectID, recipeID string) (*studiov1.Workflow, error) {
	r, err := t.Recipe(projectID, recipeID)
	if err != nil {
		return nil, err
	}
	if _, err := t.rt.Store.Dir(projectID); err != nil {
		return nil, err
	}
	if problems := workflow.Problems(r.GetWorkflow()); len(problems) > 0 {
		return nil, &workflow.Refused{Problems: problems}
	}
	if sql := strings.TrimSpace(r.GetTablesSql()); sql != "" {
		if _, err := t.rt.ChangeDatabase(ctx, projectID, sql); err != nil {
			return nil, fmt.Errorf("the recipe's tables could not be made: %w", err)
		}
	}
	saved, err := t.workflows.Save(ctx, projectID, r.GetWorkflow(), "from the recipe "+r.GetTitle())
	if err != nil {
		return nil, err
	}
	if notes, err := t.rt.Store.Context(projectID); err == nil && strings.TrimSpace(notes) == "" && strings.TrimSpace(r.GetNotes()) != "" {
		if err := t.rt.SaveContext(projectID, r.GetNotes()); err != nil {
			return nil, err
		}
	}
	if app := strings.TrimSpace(r.GetAppJson()); app != "" {
		note := "From the recipe " + r.GetTitle()
		if _, err := t.rt.WriteApp(ctx, projectID, app, note); errors.Is(err, studio.ErrNoChecker) {
			_, err = t.rt.SaveApp(projectID, app, note)
			if err != nil {
				return nil, err
			}
		} else if err != nil {
			return nil, err
		}
	}
	t.rt.Audit(ctx, projectID, "recipe.applied", r.GetId(), r.GetTitle(), saved.GetDigest())
	return saved, nil
}

// Save keeps a project as a recipe in the workspace: its workflow, its
// notes, its app and statements that make its tables empty. No rows are
// kept, so a recipe made at one customer carries none of their data.
func (t *Toolbox) Save(ctx context.Context, projectID, id, title, problem string) (*studiov1.Recipe, error) {
	if !project.ValidID(id) {
		return nil, fmt.Errorf("the recipe id %q must be lower case letters, digits and hyphens", id)
	}
	if strings.TrimSpace(title) == "" {
		return nil, errors.New("the recipe needs a title")
	}
	w, err := t.workflows.Workflow(projectID)
	if err != nil {
		return nil, err
	}
	if len(w.GetSteps()) == 0 {
		return nil, errors.New("this project has no workflow to keep as a recipe")
	}
	p, err := t.rt.Project(projectID)
	if err != nil {
		return nil, err
	}
	// The database's own text of each table and view keeps defaults, keys and
	// constraints, which a list of columns would lose.
	var ddl []string
	for _, q := range []string{
		"SELECT sql FROM duckdb_tables() WHERE database_name = current_database() AND NOT internal AND NOT temporary ORDER BY table_oid",
		"SELECT sql FROM duckdb_views() WHERE database_name = current_database() AND NOT internal AND NOT temporary ORDER BY view_oid",
	} {
		_, rows, _, err := p.DB.Select(ctx, q, 10000)
		if err != nil {
			return nil, fmt.Errorf("the project's tables could not be read: %w", err)
		}
		for _, row := range rows {
			text, _ := row[0].(string)
			text = strings.TrimSpace(text)
			switch {
			case strings.HasPrefix(text, "CREATE TABLE "):
				text = "CREATE TABLE IF NOT EXISTS " + strings.TrimPrefix(text, "CREATE TABLE ")
			case strings.HasPrefix(text, "CREATE VIEW "):
				text = "CREATE OR REPLACE VIEW " + strings.TrimPrefix(text, "CREATE VIEW ")
			default:
				continue
			}
			if !strings.HasSuffix(text, ";") {
				text += ";"
			}
			ddl = append(ddl, text)
		}
	}
	notes, _ := t.rt.Store.Context(projectID)
	app, _ := t.rt.Store.App(projectID)
	body := proto.Clone(w).(*studiov1.Workflow)
	body.Version, body.Digest = 0, ""
	r := &studiov1.Recipe{Title: strings.TrimSpace(title), Problem: strings.TrimSpace(problem), Workflow: body, Notes: notes, TablesSql: strings.Join(ddl, "\n\n"), AppJson: string(app)}
	raw, err := protojson.MarshalOptions{Multiline: true, Indent: "  "}.Marshal(r)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(t.kept(), 0o755); err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(t.kept(), id+".json"), raw, 0o644); err != nil {
		return nil, err
	}
	t.rt.Audit(ctx, projectID, "recipe.saved", id, r.GetTitle(), "")
	r.Id, r.SavedHere, r.Ingredients = id, true, uses(body)
	return r, nil
}
