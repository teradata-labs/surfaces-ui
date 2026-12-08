package tools

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

type fakeDB struct {
	attached   []string
	attachErr  error
	imported   []string
	changed    []string
	selectRows [][]any
}

func (f *fakeDB) Tables(context.Context) ([]studio.Table, error) {
	return []studio.Table{{Name: "contacts", Kind: "table", Rows: 2, Columns: []studio.Column{{Name: "id", Type: "INTEGER", Key: true}}}}, nil
}
func (f *fakeDB) Describe(_ context.Context, name string) (*studio.Table, error) {
	if name != "contacts" {
		return nil, errors.New("there is no table " + name)
	}
	return &studio.Table{Name: "contacts", Kind: "table", Rows: 2}, nil
}
func (f *fakeDB) Select(_ context.Context, sql string, max int) ([]string, [][]any, bool, error) {
	if !strings.HasPrefix(strings.ToUpper(sql), "SELECT") {
		return nil, nil, false, errors.New("only a SELECT statement can be run here")
	}
	return []string{"id"}, f.selectRows, max == MaxQueryRows && len(f.selectRows) == 0, nil
}
func (f *fakeDB) Change(_ context.Context, s string) (string, error) {
	f.changed = append(f.changed, s)
	return "created table deals", nil
}
func (f *fakeDB) Exec(context.Context, []studio.Statement) (int64, error) { return 0, nil }
func (f *fakeDB) Try(context.Context, []studio.Statement) error           { return nil }
func (f *fakeDB) Attach(_ context.Context, name, kind, target string, readOnly bool) error {
	if f.attachErr != nil {
		return f.attachErr
	}
	f.attached = append(f.attached, strings.Join([]string{name, kind, target, map[bool]string{true: "ro", false: "rw"}[readOnly]}, "|"))
	return nil
}
func (f *fakeDB) Detach(context.Context, string) error { return nil }
func (f *fakeDB) ImportFile(_ context.Context, path, table string) (int64, error) {
	f.imported = append(f.imported, path+"|"+table)
	return 16, nil
}
func (f *fakeDB) Mounts() []studio.Mount { return nil }
func (f *fakeDB) Close() error           { return nil }

type rig struct {
	t       *testing.T
	rt      *studio.Runtime
	db      *fakeDB
	id      string
	session *mcp.ClientSession
}

func newRig(t *testing.T) *rig {
	t.Helper()
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	db := &fakeDB{}
	rt := studio.NewRuntime(store, func(string) (studio.Database, error) { return db, nil })
	m, err := store.Create("Desk", "Tickets for the support team")
	if err != nil {
		t.Fatal(err)
	}
	server := NewServer(rt, Options{Version: "test", Getenv: func(name string) string {
		if name == "CRM_DSN" {
			return "postgres://app:hunter2@db.internal/crm"
		}
		return ""
	}})
	ct, st := mcp.NewInMemoryTransports()
	ctx := context.Background()
	if _, err := server.Connect(ctx, st, nil); err != nil {
		t.Fatal(err)
	}
	session, err := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil).Connect(ctx, ct, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = session.Close() })
	return &rig{t: t, rt: rt, db: db, id: m.ID, session: session}
}

// call runs a tool and returns its text and whether it was an error.
func (r *rig) call(name string, args map[string]any) (string, bool) {
	r.t.Helper()
	if _, ok := args["project"]; !ok && name != "component_docs" {
		args["project"] = r.id
	}
	res, err := r.session.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		r.t.Fatalf("%s: %v", name, err)
	}
	var text strings.Builder
	for _, c := range res.Content {
		if tc, ok := c.(*mcp.TextContent); ok {
			text.WriteString(tc.Text)
		}
	}
	return text.String(), res.IsError
}

// window answers checks on the rig's project with the given problems.
func (r *rig) window(problems ...*studiov1.Problem) {
	r.t.Helper()
	p, err := r.rt.Project(r.id)
	if err != nil {
		r.t.Fatal(err)
	}
	events, cancel := p.Hub.Subscribe(true)
	r.t.Cleanup(cancel)
	go func() {
		for ev := range events {
			if c := ev.GetCheckRequested(); c != nil {
				_ = p.Hub.Answer(c.GetCheckId(), problems)
			}
		}
	}()
}

func TestToolsAreListedWithSchemas(t *testing.T) {
	r := newRig(t)
	res, err := r.session.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{"read_context": true, "save_context": true, "list_tables": true, "describe_table": true, "query": true, "change_database": true, "import_file": true, "attach_database": true, "detach_database": true, "read_app": true, "write_app": true, "component_docs": true, "list_operations": true, "write_operations": true}
	for _, tool := range res.Tools {
		if !want[tool.Name] {
			t.Errorf("unexpected tool %s", tool.Name)
		}
		delete(want, tool.Name)
		if tool.Description == "" {
			t.Errorf("%s has no description", tool.Name)
		}
		schema, _ := json.Marshal(tool.InputSchema)
		if tool.Name != "component_docs" && !strings.Contains(string(schema), `"project"`) {
			t.Errorf("%s does not take a project: %s", tool.Name, schema)
		}
	}
	for name := range want {
		t.Errorf("missing tool %s", name)
	}
}

func TestReadContextGivesNotesAndTables(t *testing.T) {
	r := newRig(t)
	text, isErr := r.call("read_context", map[string]any{})
	if isErr || !strings.Contains(text, "Tickets for the support team") || !strings.Contains(text, `"contacts"`) {
		t.Fatalf("%v %s", isErr, text)
	}
	if text, isErr := r.call("read_context", map[string]any{"project": "../etc"}); !isErr {
		t.Fatalf("a project id outside the workspace was accepted: %s", text)
	}
}

func TestSaveContext(t *testing.T) {
	r := newRig(t)
	if _, isErr := r.call("save_context", map[string]any{"notes": "  "}); !isErr {
		t.Fatal("empty notes were saved")
	}
	if text, isErr := r.call("save_context", map[string]any{"notes": "Open means closed_at is null."}); isErr {
		t.Fatal(text)
	}
	if notes, _ := r.rt.Store.Context(r.id); notes != "Open means closed_at is null.\n" {
		t.Fatalf("notes %q", notes)
	}
}

func TestQueryAndChange(t *testing.T) {
	r := newRig(t)
	r.db.selectRows = [][]any{{1}, {2}}
	if text, isErr := r.call("query", map[string]any{"sql": "SELECT id FROM contacts"}); isErr || !strings.Contains(text, `"rows":[[1],[2]]`) {
		t.Fatalf("%v %s", isErr, text)
	}
	if _, isErr := r.call("query", map[string]any{"sql": "DELETE FROM contacts"}); !isErr {
		t.Fatal("a statement that changes rows ran through query")
	}
	if text, isErr := r.call("change_database", map[string]any{"sql": "CREATE TABLE deals (id INTEGER)"}); isErr || !strings.Contains(text, "created table deals") {
		t.Fatalf("%v %s", isErr, text)
	}
	if changes, _ := r.rt.Store.Changes(r.id); len(changes) != 1 || changes[0].SQL != "CREATE TABLE deals (id INTEGER)" {
		t.Fatalf("changes %+v", changes)
	}
}

func TestImportFileStaysInTheImportsFolder(t *testing.T) {
	r := newRig(t)
	dir, _ := r.rt.Store.Dir(r.id)
	os.MkdirAll(filepath.Join(dir, ImportsDir), 0o755)
	os.WriteFile(filepath.Join(dir, ImportsDir, "accounts.csv"), []byte("id\n1\n"), 0o644)
	for _, file := range []string{"../studio.json", "/etc/passwd", "sub/accounts.csv", ".hidden", "missing.csv", ""} {
		if text, isErr := r.call("import_file", map[string]any{"file": file, "table": "accounts"}); !isErr {
			t.Errorf("import of %q was accepted: %s", file, text)
		}
	}
	if _, isErr := r.call("import_file", map[string]any{"file": "accounts.csv", "table": "accounts; DROP TABLE x"}); !isErr {
		t.Error("a table name with a statement in it was accepted")
	}
	if len(r.db.imported) != 0 {
		t.Fatalf("refused imports reached the database: %v", r.db.imported)
	}
	text, isErr := r.call("import_file", map[string]any{"file": "accounts.csv", "table": "accounts"})
	if isErr || !strings.Contains(text, `"rows":16`) {
		t.Fatalf("%v %s", isErr, text)
	}
	if changes, _ := r.rt.Store.Changes(r.id); len(changes) != 1 || !strings.Contains(changes[0].Summary, "loaded 16 rows into accounts") {
		t.Fatalf("changes %+v", changes)
	}
}

func TestAttachNeverTakesOrRepeatsAConnectionString(t *testing.T) {
	r := newRig(t)
	if _, isErr := r.call("attach_database", map[string]any{"name": "crm", "kind": "postgres", "secret": "postgres://app:pw@h/db"}); !isErr {
		t.Fatal("a connection string was accepted as a secret name")
	}
	if text, isErr := r.call("attach_database", map[string]any{"name": "crm", "kind": "postgres", "secret": "NOT_SET"}); !isErr || !strings.Contains(text, "NOT_SET is not set") {
		t.Fatalf("%v %s", isErr, text)
	}
	if _, isErr := r.call("attach_database", map[string]any{"name": "crm", "kind": "oracle", "secret": "CRM_DSN"}); !isErr {
		t.Fatal("an unknown kind was accepted")
	}
	text, isErr := r.call("attach_database", map[string]any{"name": "crm", "kind": "postgres", "secret": "CRM_DSN"})
	if isErr {
		t.Fatal(text)
	}
	if len(r.db.attached) != 1 || r.db.attached[0] != "crm|postgres|postgres://app:hunter2@db.internal/crm|ro" {
		t.Fatalf("attached %v", r.db.attached)
	}
	dir, _ := r.rt.Store.Dir(r.id)
	kept, _ := os.ReadFile(filepath.Join(dir, studio.ConnectionsFile))
	audit, _ := r.rt.Store.Audit(r.id, 0)
	if len(audit) == 0 || !strings.Contains(string(kept), "CRM_DSN") {
		t.Fatalf("the connection was not kept or recorded: %s %v", kept, audit)
	}
	if strings.Contains(text, "hunter2") || strings.Contains(string(kept)+audit[0].Summary, "hunter2") {
		t.Fatal("the connection string was repeated to the agent or recorded")
	}
	r.db.attachErr = errors.New(`could not connect to "postgres://app:hunter2@db.internal/crm"`)
	text, isErr = r.call("attach_database", map[string]any{"name": "crm2", "kind": "postgres", "secret": "CRM_DSN"})
	if !isErr || strings.Contains(text, "hunter2") {
		t.Fatalf("the engine's message reached the agent: %s", text)
	}
}

func TestWriteApp(t *testing.T) {
	app := map[string]any{"id": "desk", "title": "Desk", "pages": []any{map[string]any{"route": "/"}, map[string]any{"route": "/tickets/[id]"}}}

	t.Run("refused with no window", func(t *testing.T) {
		r := newRig(t)
		text, isErr := r.call("write_app", map[string]any{"app": app})
		if !isErr || !strings.Contains(text, "no Studio window is open") {
			t.Fatalf("%v %s", isErr, text)
		}
	})
	t.Run("problems go back to the agent", func(t *testing.T) {
		r := newRig(t)
		r.window(&studiov1.Problem{Path: "/pages/1/page", Message: "the query has no column `value`"})
		text, isErr := r.call("write_app", map[string]any{"app": app})
		if !isErr || !strings.Contains(text, "- /pages/1/page: the query has no column `value`") {
			t.Fatalf("%v %s", isErr, text)
		}
		if m, _ := r.rt.Store.Get(r.id); m.AppVersion != 0 {
			t.Fatal("a refused app was kept")
		}
	})
	t.Run("kept", func(t *testing.T) {
		r := newRig(t)
		r.window()
		text, isErr := r.call("write_app", map[string]any{"app": app, "note": "Tickets and a ticket page"})
		if isErr || !strings.Contains(text, `"kept":true`) || !strings.Contains(text, `"/tickets/[id]"`) {
			t.Fatalf("%v %s", isErr, text)
		}
		read, _ := r.call("read_app", map[string]any{})
		if !strings.Contains(read, `"version":2`) || !strings.Contains(read, `"title":"Desk"`) {
			t.Fatalf("read_app: %s", read)
		}
	})
}

func TestComponentDocs(t *testing.T) {
	r := newRig(t)
	text, isErr := r.call("component_docs", map[string]any{"names": []string{"Chart", "Nope"}})
	if isErr || !strings.Contains(text, "Chart") || !strings.Contains(text, "Not in the catalog: Nope") {
		t.Fatalf("%v %.300s", isErr, text)
	}
}
