package operations_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/structpb"

	surfacesv1 "github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1"
	"github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1/surfacesv1connect"
	"github.com/teradata-labs/loom-studio/internal/app"
	"github.com/teradata-labs/loom-studio/internal/operations"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

func ptr[T any](v T) *T { return &v }

var notes = []operations.Definition{
	{ID: "add-note", Title: "Add note", Description: "Adds a note to an account.", Effect: "create", Table: "notes",
		Args: []operations.Field{
			{Name: "account", Label: "Account", Type: "text", Required: true, MaxLength: ptr(uint32(20))},
			{Name: "body", Label: "Note", Type: "text", Required: true},
			{Name: "weight", Label: "Weight", Type: "integer", Min: ptr(1.0), Max: ptr(5.0)},
			{Name: "kind", Label: "Kind", Type: "choice", Options: []string{"call", "email"}},
		},
		Statements: []string{"INSERT INTO notes (id, account, body, weight, kind, written_by, version) VALUES (:new_id, :account, :body, :weight, :kind, :actor, 1)"}},
	{ID: "edit-note", Title: "Save note", Effect: "update", Table: "notes",
		Args: []operations.Field{
			{Name: "id", Label: "Id", Type: "text", Required: true},
			{Name: "body", Label: "Note", Type: "text", Required: true},
			{Name: "version", Label: "Version", Type: "integer", Required: true},
		},
		Statements: []string{"UPDATE notes SET body = :body, version = version + 1 WHERE id = :id AND version = :version"}},
	{ID: "delete-note", Title: "Delete note", Description: "Removes the note for good.", Effect: "delete", Table: "notes", ReasonRequired: true,
		Args:       []operations.Field{{Name: "id", Label: "Id", Type: "text", Required: true}},
		Statements: []string{"DELETE FROM notes WHERE id = :id"}},
}

type fixture struct {
	rt     *studio.Runtime
	id     string
	client surfacesv1connect.OperationServiceClient
}

func setUp(t *testing.T) *fixture {
	t.Helper()
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rt := studio.NewRuntime(store, app.OpenDatabase)
	t.Cleanup(rt.Close)
	m, err := store.Create("Notes", "")
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if _, err := rt.ChangeDatabase(ctx, m.ID, "CREATE TABLE notes (id VARCHAR PRIMARY KEY, account VARCHAR NOT NULL, body VARCHAR NOT NULL, weight INTEGER, kind VARCHAR, written_by VARCHAR, version INTEGER)"); err != nil {
		t.Fatal(err)
	}
	if err := operations.Save(ctx, rt, m.ID, notes); err != nil {
		t.Fatal(err)
	}
	mount := operations.New(rt, func() string { return "Sam at the desk" }).Mount()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mount.Handler.ServeHTTP(w, r.WithContext(operations.WithProject(r.Context(), m.ID)))
	}))
	t.Cleanup(srv.Close)
	return &fixture{rt: rt, id: m.ID, client: surfacesv1connect.NewOperationServiceClient(srv.Client(), srv.URL)}
}

func (f *fixture) run(t *testing.T, req *surfacesv1.RunOperationRequest) *surfacesv1.RunOperationResponse {
	t.Helper()
	res, err := f.client.RunOperation(context.Background(), connect.NewRequest(req))
	if err != nil {
		t.Fatal(err)
	}
	return res.Msg
}

func (f *fixture) rows(t *testing.T, sql string) [][]any {
	t.Helper()
	p, err := f.rt.Project(f.id)
	if err != nil {
		t.Fatal(err)
	}
	_, rows, _, err := p.DB.Select(context.Background(), sql, 100)
	if err != nil {
		t.Fatal(err)
	}
	return rows
}

func args(t *testing.T, values map[string]any) *structpb.Struct {
	t.Helper()
	s, err := structpb.NewStruct(values)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestAPageSavesARow(t *testing.T) {
	f := setUp(t)
	list, err := f.client.ListOperations(context.Background(), connect.NewRequest(&surfacesv1.ListOperationsRequest{}))
	if err != nil {
		t.Fatal(err)
	}
	if len(list.Msg.Operations) != 3 || list.Msg.Operations[0].GetRisk() != surfacesv1.ApprovalRisk_APPROVAL_RISK_LOW || list.Msg.Operations[2].GetRisk() != surfacesv1.ApprovalRisk_APPROVAL_RISK_HIGH {
		t.Fatalf("operations: %v", list.Msg.Operations)
	}
	if got := list.Msg.Operations[0].GetRefreshes(); len(got) != 1 || got[0] != "app" {
		t.Errorf("views to read again: %v", got)
	}

	bad := f.run(t, &surfacesv1.RunOperationRequest{OperationId: "add-note", Args: args(t, map[string]any{"account": strings.Repeat("a", 21), "weight": 9, "kind": "fax", "table": "x"})})
	if bad.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_INVALID {
		t.Fatalf("status %v", bad.GetStatus())
	}
	wrong := map[string]bool{}
	for _, e := range bad.GetErrors() {
		wrong[e.GetField()] = true
	}
	for _, field := range []string{"account", "body", "weight", "kind", "table"} {
		if !wrong[field] {
			t.Errorf("no error for %s: %v", field, bad.GetErrors())
		}
	}
	if n := len(f.rows(t, "SELECT * FROM notes")); n != 0 {
		t.Fatalf("%d rows were written by values that did not pass", n)
	}

	req := &surfacesv1.RunOperationRequest{OperationId: "add-note", IdempotencyKey: "press-1", Args: args(t, map[string]any{"account": "A-1", "body": "Called; it's fine", "weight": 3, "kind": "call"})}
	done := f.run(t, req)
	if done.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_DONE || done.GetAffected() != 1 {
		t.Fatalf("%v", done)
	}
	made := done.GetResult().AsMap()["id"]
	rows := f.rows(t, "SELECT id, account, body, weight, kind, written_by FROM notes")
	if len(rows) != 1 || rows[0][0] != made || rows[0][2] != "Called; it's fine" || rows[0][5] != "Sam at the desk" {
		t.Fatalf("rows %v, made %v", rows, made)
	}
	// The same press again runs nothing more.
	if again := f.run(t, req); again.GetRunId() != done.GetRunId() {
		t.Error("a press sent twice was run twice")
	}
	if n := len(f.rows(t, "SELECT * FROM notes")); n != 1 {
		t.Fatalf("%d rows after the same press twice", n)
	}

	// A save over someone else's change is refused: the version no longer matches.
	edit := func(version int) *surfacesv1.RunOperationResponse {
		return f.run(t, &surfacesv1.RunOperationRequest{OperationId: "edit-note", Args: args(t, map[string]any{"id": made, "body": "Called twice", "version": version})})
	}
	if res := edit(1); res.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_DONE {
		t.Fatalf("%v", res)
	}
	if res := edit(1); res.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_STALE {
		t.Fatalf("a stale save: %v", res)
	}

	dup := f.run(t, &surfacesv1.RunOperationRequest{OperationId: "add-note", Args: args(t, map[string]any{"account": "A-1", "body": "x"})})
	if dup.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_DONE {
		t.Fatalf("a second note: %v", dup)
	}

	runs, err := f.client.ListOperationRuns(context.Background(), connect.NewRequest(&surfacesv1.ListOperationRunsRequest{}))
	if err != nil {
		t.Fatal(err)
	}
	if len(runs.Msg.Runs) != 5 || runs.Msg.Runs[0].GetOperationId() != "add-note" || runs.Msg.Runs[4].GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_INVALID {
		t.Fatalf("runs: %v", runs.Msg.Runs)
	}
	dir, _ := f.rt.Store.Dir(f.id)
	for _, name := range []string{operations.RunsFile, project.AuditFile} {
		raw, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(raw), "Called") {
			t.Errorf("%s holds a value a person typed", name)
		}
		if !strings.Contains(string(raw), "Sam at the desk") {
			t.Errorf("%s does not say who", name)
		}
	}
}

func TestADeleteWaitsForAPerson(t *testing.T) {
	f := setUp(t)
	made := f.run(t, &surfacesv1.RunOperationRequest{OperationId: "add-note", Args: args(t, map[string]any{"account": "A-1", "body": "x"})}).GetResult().AsMap()["id"]
	req := func(answer *surfacesv1.ApprovalAnswer) *surfacesv1.RunOperationRequest {
		return &surfacesv1.RunOperationRequest{OperationId: "delete-note", IdempotencyKey: "press-9", Args: args(t, map[string]any{"id": made}), Approval: answer}
	}
	count := func() int { return len(f.rows(t, "SELECT * FROM notes")) }

	asked := f.run(t, req(nil))
	ask := asked.GetApproval()
	if asked.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_NEEDS_APPROVAL || ask.GetDigest() == "" || !ask.GetReasonRequired() || ask.GetSubject().AsMap()["operation"] != "delete-note" {
		t.Fatalf("%v", asked)
	}
	if count() != 1 {
		t.Fatal("deleted before anyone approved")
	}
	for name, answer := range map[string]*surfacesv1.ApprovalAnswer{
		"another digest": {Id: ask.GetId(), Allow: true, Digest: "sha256:0000", Reason: "dup"},
		"no reason":      {Id: ask.GetId(), Allow: true, Digest: ask.GetDigest()},
	} {
		if res := f.run(t, req(answer)); res.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_NEEDS_APPROVAL || count() != 1 {
			t.Fatalf("%s: %v", name, res)
		}
	}
	yes := f.run(t, req(&surfacesv1.ApprovalAnswer{Id: ask.GetId(), Allow: true, Digest: ask.GetDigest(), Reason: "A duplicate"}))
	if yes.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_DONE || count() != 0 {
		t.Fatalf("%v", yes)
	}

	// No is recorded, and changes nothing.
	other := f.run(t, &surfacesv1.RunOperationRequest{OperationId: "add-note", Args: args(t, map[string]any{"account": "A-2", "body": "y"})}).GetResult().AsMap()["id"]
	no := f.run(t, &surfacesv1.RunOperationRequest{OperationId: "delete-note", Args: args(t, map[string]any{"id": other}), Approval: &surfacesv1.ApprovalAnswer{Allow: false}})
	if no.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_REFUSED || count() != 1 {
		t.Fatalf("%v", no)
	}
	trail, err := f.rt.Store.Audit(f.id, 0)
	if err != nil {
		t.Fatal(err)
	}
	var actions []string
	for _, e := range trail {
		if strings.HasPrefix(e.Action, "operation.") {
			actions = append(actions, e.Action)
		}
	}
	if got := strings.Join(actions, " "); got != "operation.refused operation.ran operation.ran operation.ran" {
		t.Errorf("audit: %s", got)
	}
}

func TestOperationsThatAreNotKept(t *testing.T) {
	f := setUp(t)
	one := func(change func(*operations.Definition)) []operations.Definition {
		d := notes[0]
		d.Args = append([]operations.Field(nil), d.Args...)
		d.Statements = append([]string(nil), d.Statements...)
		change(&d)
		return []operations.Definition{d}
	}
	cases := map[string][]operations.Definition{
		"would change every row": one(func(d *operations.Definition) {
			d.Effect = "delete"
			d.Args = nil
			d.Statements = []string{"DELETE FROM notes"}
		}),
		"must be one INSERT, UPDATE": one(func(d *operations.Definition) { d.Statements = []string{"DROP TABLE notes"} }),
		"more than one statement": one(func(d *operations.Definition) {
			d.Statements = []string{"INSERT INTO notes (id) VALUES (:new_id); DELETE FROM notes WHERE id = :account"}
		}),
		"which is not an argument": one(func(d *operations.Definition) {
			d.Statements[0] = strings.Replace(d.Statements[0], ":kind", ":sort", 1)
		}),
		"no statement uses it": one(func(d *operations.Definition) {
			d.Args = append(d.Args, operations.Field{Name: "extra", Label: "Extra", Type: "text"})
		}),
		"is taken": one(func(d *operations.Definition) {
			d.Args = append(d.Args, operations.Field{Name: "actor", Label: "Who", Type: "text"})
		}),
		"write a value as :name":       one(func(d *operations.Definition) { d.Statements = []string{"INSERT INTO notes (id) VALUES ($1)"} }),
		"none of its statements is an": one(func(d *operations.Definition) { d.Effect = "update" }),
		"notes_archive": one(func(d *operations.Definition) {
			d.Statements[0] = strings.Replace(d.Statements[0], "INTO notes", "INTO notes_archive", 1)
		}),
		"wieght": one(func(d *operations.Definition) {
			d.Statements[0] = strings.Replace(d.Statements[0], "weight,", "wieght,", 1)
		}),
	}
	for want, list := range cases {
		err := operations.Save(context.Background(), f.rt, f.id, list)
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("want a refusal with %q, got %v", want, err)
		}
	}
	// A value in text, a cast and a comment are not taken for values to fill in.
	fine := one(func(d *operations.Definition) {
		d.Statements = []string{"INSERT INTO notes (id, account, body, weight, kind, written_by) -- :not_a_value\n VALUES (:new_id, :account, :body || ' at 10:30', :weight::INTEGER, :kind, /* :nor_this */ :actor)"}
	})
	if err := operations.Save(context.Background(), f.rt, f.id, fine); err != nil {
		t.Fatal(err)
	}
	res := f.run(t, &surfacesv1.RunOperationRequest{OperationId: "add-note", Args: args(t, map[string]any{"account": "A-1", "body": "Rang", "weight": 2})})
	if res.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_DONE {
		t.Fatalf("%v", res)
	}
	if rows := f.rows(t, "SELECT body FROM notes"); len(rows) != 1 || rows[0][0] != "Rang at 10:30" {
		t.Fatalf("%v", rows)
	}
	// What was kept before a refusal is still there, and nothing was changed by trying.
	if _, err := f.client.GetOperation(context.Background(), connect.NewRequest(&surfacesv1.GetOperationRequest{Id: "edit-note"})); connect.CodeOf(err) != connect.CodeNotFound {
		t.Errorf("an operation that was replaced is still there: %v", err)
	}
}

func TestARuleOfTheTableBroken(t *testing.T) {
	f := setUp(t)
	ctx := context.Background()
	if _, err := f.rt.ChangeDatabase(ctx, f.id, "CREATE TABLE codes (code VARCHAR PRIMARY KEY)"); err != nil {
		t.Fatal(err)
	}
	add := []operations.Definition{{ID: "add-code", Title: "Add code", Effect: "create", Table: "codes",
		Args: []operations.Field{{Name: "code", Label: "Code", Type: "text", Required: true}}, Statements: []string{"INSERT INTO codes (code) VALUES (:code)"}}}
	if err := operations.Save(ctx, f.rt, f.id, add); err != nil {
		t.Fatal(err)
	}
	if n := len(f.rows(t, "SELECT * FROM codes")); n != 0 {
		t.Fatalf("trying the statements left %d rows behind", n)
	}
	req := &surfacesv1.RunOperationRequest{OperationId: "add-code", Args: args(t, map[string]any{"code": "secret-value-7"})}
	if res := f.run(t, req); res.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_DONE {
		t.Fatalf("%v", res)
	}
	again := f.run(t, req)
	if again.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_FAILED || strings.Contains(again.GetMessage(), "secret-value-7") {
		t.Fatalf("%v", again)
	}
	dir, _ := f.rt.Store.Dir(f.id)
	for _, name := range []string{operations.RunsFile, project.AuditFile} {
		if raw, _ := os.ReadFile(filepath.Join(dir, name)); strings.Contains(string(raw), "secret-value-7") {
			t.Errorf("%s holds the value", name)
		}
	}
}
