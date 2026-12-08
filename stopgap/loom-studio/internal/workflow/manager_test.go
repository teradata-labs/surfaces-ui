package workflow_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/structpb"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/app"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

type fakeAgent struct {
	rt   *studio.Runtime
	seen []string
	fail error
}

// Do stands in for a model: it does the one thing the test's instructions ask for, through the runtime.
func (a *fakeAgent) Do(ctx context.Context, id, instructions string) (workflow.Result, error) {
	a.seen = append(a.seen, instructions)
	if a.fail != nil {
		return workflow.Result{Session: "s-1"}, a.fail
	}
	if _, err := a.rt.ChangeDatabase(ctx, id, "UPDATE invoices SET status = 'checked'"); err != nil {
		return workflow.Result{}, err
	}
	return workflow.Result{Text: "Marked every invoice as checked.", Session: "s-1", By: "Loom · test-model"}, nil
}

func setup(t *testing.T) (*studio.Runtime, *workflow.Manager, *fakeAgent, string) {
	t.Helper()
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rt := studio.NewRuntime(store, app.OpenDatabase)
	t.Cleanup(rt.Close)
	p, err := store.Create("Invoices", "")
	if err != nil {
		t.Fatal(err)
	}
	dir, _ := store.Dir(p.ID)
	if err := os.MkdirAll(filepath.Join(dir, project.ImportsDir), 0o755); err != nil {
		t.Fatal(err)
	}
	write := func(name, body string) {
		if err := os.WriteFile(filepath.Join(dir, project.ImportsDir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("march.csv", "id,amount,status\n1,100,new\n2,250,new\n3,75,new\n")
	write("april.csv", "id,amount,status\n4,40,new\n")
	agent := &fakeAgent{rt: rt}
	m := workflow.NewManager(rt, func() workflow.Agent { return agent })
	return rt, m, agent, p.ID
}

func invoices() *studiov1.Workflow {
	return &studiov1.Workflow{
		Title:      "Monthly invoices",
		Parameters: []*studiov1.Parameter{{Name: "file", Label: "Invoice file", Kind: studiov1.ParameterKind_PARAMETER_KIND_FILE, Required: true}, {Name: "month", Kind: studiov1.ParameterKind_PARAMETER_KIND_TEXT, DefaultValue: "this month"}},
		Steps: []*studiov1.Step{
			{Id: "load", Title: "Load the file", Kind: &studiov1.Step_Import{Import: &studiov1.ImportStep{File: "{{file}}", Table: "invoices", Mode: studiov1.ImportMode_IMPORT_MODE_REPLACE}}},
			{Id: "check", Title: "Check them", Kind: &studiov1.Step_Agent{Agent: &studiov1.AgentStep{Instructions: "Check the invoices for {{month}}.", Writes: []string{"invoices"}}}},
			{Id: "look", Title: "Look at the result", Kind: &studiov1.Step_Review{Review: &studiov1.ReviewStep{Question: "Do these look right?", Sql: "SELECT * FROM invoices"}}},
			{Id: "total", Title: "Total them", Approval: true, Kind: &studiov1.Step_Sql{Sql: &studiov1.SqlStep{Statements: "CREATE OR REPLACE TABLE totals AS SELECT sum(amount) AS total, count(*) AS n FROM invoices WHERE status = 'checked'"}}},
		},
	}
}

func params(t *testing.T, kv map[string]any) *structpb.Struct {
	t.Helper()
	s, err := structpb.NewStruct(kv)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// waiting polls until the run waits on a step, and returns it.
func waiting(t *testing.T, m *workflow.Manager, id string, number uint32, step string) *studiov1.StepRun {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		run, err := m.Run(id, number)
		if err != nil {
			t.Fatal(err)
		}
		for _, s := range run.GetSteps() {
			if s.GetStepId() == step && s.GetState() == studiov1.RunState_RUN_STATE_WAITING {
				return s
			}
		}
		if run.GetEndedAt() != "" {
			t.Fatalf("run ended as %s before waiting on %s: %v", run.GetState(), step, run.GetSteps())
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("run never waited on %s", step)
	return nil
}

func TestARunLoadsAsksTheAgentAndWaitsForAPerson(t *testing.T) {
	rt, m, agent, id := setup(t)
	ctx := studio.WithActor(context.Background(), "Dana")
	saved, err := m.Save(ctx, id, invoices(), "first")
	if err != nil {
		t.Fatal(err)
	}
	if saved.GetVersion() != 1 || !strings.HasPrefix(saved.GetDigest(), "sha256:") {
		t.Fatalf("saved as %d %q", saved.GetVersion(), saved.GetDigest())
	}
	run, err := m.Start(ctx, id, params(t, map[string]any{"file": "march.csv"}))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m.Start(ctx, id, params(t, map[string]any{"file": "march.csv"})); !errors.Is(err, workflow.ErrBusy) {
		t.Fatalf("a second run was started: %v", err)
	}
	look := waiting(t, m, id, run.GetNumber(), "look")
	if look.GetAsk().GetSql() != "SELECT * FROM invoices" {
		t.Fatalf("ask: %v", look.GetAsk())
	}
	if _, err := m.Answer(ctx, id, run.GetNumber(), "look", "sha256:other", true, ""); err == nil {
		t.Fatal("an answer to something else was taken")
	}
	if _, err := m.Answer(ctx, id, run.GetNumber(), "total", look.GetAsk().GetDigest(), true, ""); err == nil {
		t.Fatal("an answer to another step was taken")
	}
	if _, err := m.Answer(ctx, id, run.GetNumber(), "look", look.GetAsk().GetDigest(), true, "matches the ledger"); err != nil {
		t.Fatal(err)
	}
	total := waiting(t, m, id, run.GetNumber(), "total")
	if !strings.Contains(total.GetAsk().GetSql(), "CREATE OR REPLACE TABLE totals") {
		t.Fatalf("the approver was not shown the statements: %v", total.GetAsk())
	}
	if _, err := m.Answer(ctx, id, run.GetNumber(), "total", total.GetAsk().GetDigest(), true, ""); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	done, err := m.Run(id, run.GetNumber())
	if err != nil {
		t.Fatal(err)
	}
	if done.GetState() != studiov1.RunState_RUN_STATE_DONE || done.GetStartedBy() != "Dana" || done.GetWorkflowDigest() != saved.GetDigest() {
		t.Fatalf("run: %v", done)
	}
	if got := agent.seen; len(got) != 1 || got[0] != "Check the invoices for this month." {
		t.Fatalf("the agent was told %q", got)
	}
	if s := done.GetSteps()[1]; s.GetDoneBy() != "Loom · test-model" || s.GetAgentSession() != "s-1" {
		t.Fatalf("agent step: %v", s)
	}
	if s := done.GetSteps()[2]; s.GetAnsweredBy() != "Dana" || s.GetReason() != "matches the ledger" {
		t.Fatalf("review step: %v", s)
	}
	p, _ := rt.Project(id)
	_, rows, _, err := p.DB.Select(context.Background(), "SELECT total, n FROM totals", 10)
	if err != nil || len(rows) != 1 {
		t.Fatalf("totals: %v %v", rows, err)
	}
	if n, ok := rows[0][1].(int64); !ok || n != 3 {
		t.Fatalf("counted %v invoices", rows[0][1])
	}

	// The same workflow again with another file replaces the rows: repeatable.
	again, err := m.Start(ctx, id, params(t, map[string]any{"file": "april.csv", "month": "April"}))
	if err != nil {
		t.Fatal(err)
	}
	if again.GetNumber() != 2 {
		t.Fatalf("second run is number %d", again.GetNumber())
	}
	look = waiting(t, m, id, 2, "look")
	if _, err := m.Answer(studio.WithActor(ctx, "Sam"), id, 2, "look", look.GetAsk().GetDigest(), false, "one is missing"); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	refused, _ := m.Run(id, 2)
	if refused.GetState() != studiov1.RunState_RUN_STATE_REFUSED || refused.GetSteps()[3].GetState() != studiov1.RunState_RUN_STATE_SKIPPED {
		t.Fatalf("refused run: %v", refused)
	}
	_, rows, _, _ = p.DB.Select(context.Background(), "SELECT count(*) FROM invoices", 10)
	if n, _ := rows[0][0].(int64); n != 1 {
		t.Fatalf("invoices has %v rows after a replacing load of one", rows[0][0])
	}

	audit, err := rt.Store.Audit(id, 0)
	if err != nil {
		t.Fatal(err)
	}
	var actions []string
	for i := len(audit) - 1; i >= 0; i-- {
		actions = append(actions, audit[i].Actor+" "+audit[i].Action)
		if strings.Contains(audit[i].Summary, "250") {
			t.Fatalf("the audit trail holds a row value: %v", audit[i])
		}
	}
	trail := strings.Join(actions, "\n")
	for _, want := range []string{"Dana workflow.saved", "Dana run.started", "Studio step.done", "agent database.changed", "Loom · test-model step.done", "Dana step.approved", "Sam step.refused", "Studio run.ended"} {
		if !strings.Contains(trail, want) {
			t.Errorf("the audit trail has no %q:\n%s", want, trail)
		}
	}
}

func TestAFailedStepStopsTheRunAndSaysWhy(t *testing.T) {
	_, m, agent, id := setup(t)
	agent.fail = errors.New("the model did not answer")
	ctx := context.Background()
	if _, err := m.Save(ctx, id, invoices(), ""); err != nil {
		t.Fatal(err)
	}
	run, err := m.Start(ctx, id, params(t, map[string]any{"file": "march.csv"}))
	if err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, _ := m.Run(id, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_FAILED || got.GetSteps()[1].GetError() != "The model did not answer." || got.GetSteps()[2].GetState() != studiov1.RunState_RUN_STATE_SKIPPED {
		t.Fatalf("run: %v", got)
	}
}

func TestCancelStopsAWaitingRun(t *testing.T) {
	_, m, _, id := setup(t)
	ctx := context.Background()
	if _, err := m.Save(ctx, id, invoices(), ""); err != nil {
		t.Fatal(err)
	}
	run, _ := m.Start(ctx, id, params(t, map[string]any{"file": "march.csv"}))
	waiting(t, m, id, run.GetNumber(), "look")
	got, err := m.Cancel(ctx, id, run.GetNumber())
	if err != nil {
		t.Fatal(err)
	}
	if got.GetState() != studiov1.RunState_RUN_STATE_CANCELLED {
		t.Fatalf("run: %v", got)
	}
}

func TestWhatIsRefused(t *testing.T) {
	_, m, _, id := setup(t)
	ctx := context.Background()
	bad := invoices()
	bad.Steps[0].Id = "Load It"
	bad.Steps[1].GetAgent().Instructions = "Check {{year}}."
	bad.Steps = append(bad.Steps, &studiov1.Step{Id: "check", Title: "Again"})
	_, err := m.Save(ctx, id, bad, "")
	var refused *workflow.Refused
	if !errors.As(err, &refused) || len(refused.Problems) != 4 {
		t.Fatalf("problems: %v", err)
	}
	if _, err := m.Start(ctx, id, nil); err == nil {
		t.Fatal("a run of nothing was started")
	}
	if _, err := m.Save(ctx, id, invoices(), ""); err != nil {
		t.Fatal(err)
	}
	for name, given := range map[string]map[string]any{
		"missing":      {},
		"not there":    {"file": "may.csv"},
		"leaves":       {"file": "../studio.json"},
		"not declared": {"file": "march.csv", "extra": "x"},
	} {
		if _, err := m.Start(ctx, id, params(t, given)); err == nil {
			t.Errorf("%s: a run was started", name)
		}
	}
}

func TestARunLeftGoingIsMarkedFailed(t *testing.T) {
	rt, m, _, id := setup(t)
	dir, _ := rt.Store.Dir(id)
	left := &studiov1.Run{Number: 1, State: studiov1.RunState_RUN_STATE_WAITING, Steps: []*studiov1.StepRun{{StepId: "a", State: studiov1.RunState_RUN_STATE_DONE}, {StepId: "b", State: studiov1.RunState_RUN_STATE_WAITING}, {StepId: "c", State: studiov1.RunState_RUN_STATE_PENDING}}}
	if err := workflow.WriteRun(dir, left); err != nil {
		t.Fatal(err)
	}
	got, err := m.Run(id, 1)
	if err != nil {
		t.Fatal(err)
	}
	if got.GetState() != studiov1.RunState_RUN_STATE_FAILED || got.GetSteps()[1].GetError() == "" || got.GetSteps()[2].GetState() != studiov1.RunState_RUN_STATE_SKIPPED {
		t.Fatalf("run: %v", got)
	}
}

func TestCheckedRowsAreSentToAnotherDatabaseOnlyAfterAPersonApproves(t *testing.T) {
	rt, m, _, id := setup(t)
	dir, _ := rt.Store.Dir(id)
	ctx := studio.WithActor(context.Background(), "Dana")
	// The destination: another DuckDB file, as a customer's own database stands in for.
	dest := filepath.Join(dir, project.ImportsDir, "ledger.duckdb")
	db, err := app.OpenDatabase(dest)
	if err != nil {
		t.Fatal(err)
	}
	db.Close()

	flow := &studiov1.Workflow{Title: "Send invoices", Steps: []*studiov1.Step{
		{Id: "load", Title: "Load", Kind: &studiov1.Step_Import{Import: &studiov1.ImportStep{File: "march.csv", Table: "invoices", Mode: studiov1.ImportMode_IMPORT_MODE_REPLACE}}},
		{Id: "send", Title: "Send to the ledger", Kind: &studiov1.Step_Copy{Copy: &studiov1.CopyStep{Sql: "SELECT id, amount FROM invoices WHERE amount >= 100", Connection: "ledger", Table: "payable", Mode: studiov1.ImportMode_IMPORT_MODE_REPLACE}}},
	}}
	if _, err := m.Save(ctx, id, flow, ""); err != nil {
		t.Fatal(err)
	}

	// With no such connection the run fails at the step and says so.
	run, _ := m.Start(ctx, id, nil)
	m.Wait(id)
	got, _ := m.Run(id, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_FAILED || !strings.Contains(got.GetSteps()[1].GetError(), "no connection named") {
		t.Fatalf("run without the connection: %v", got)
	}

	// Connected to read only, it is refused after approval, and nothing is written.
	if _, err := rt.Connect(ctx, id, studio.Connection{Name: "ledger", Kind: "duckdb", File: "ledger.duckdb"}); err != nil {
		t.Fatal(err)
	}
	run, _ = m.Start(ctx, id, nil)
	ask := waiting(t, m, id, run.GetNumber(), "send").GetAsk()
	if !strings.Contains(ask.GetQuestion(), "payable in ledger") || !strings.Contains(ask.GetDetail(), "cannot undo") || ask.GetSql() == "" {
		t.Fatalf("the approver was shown: %v", ask)
	}
	if _, err := m.Answer(ctx, id, run.GetNumber(), "send", ask.GetDigest(), true, ""); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, _ = m.Run(id, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_FAILED || !strings.Contains(got.GetSteps()[1].GetError(), "read only") {
		t.Fatalf("run to a read-only connection: %v", got)
	}

	if _, err := rt.Disconnect(ctx, id, "ledger"); err != nil {
		t.Fatal(err)
	}
	if _, err := rt.Connect(ctx, id, studio.Connection{Name: "ledger", Kind: "duckdb", File: "ledger.duckdb", Write: true}); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ { // twice: replacing makes it repeatable
		run, err = m.Start(ctx, id, nil)
		if err != nil {
			t.Fatal(err)
		}
		ask = waiting(t, m, id, run.GetNumber(), "send").GetAsk()
		if _, err := m.Answer(ctx, id, run.GetNumber(), "send", ask.GetDigest(), true, "month end"); err != nil {
			t.Fatal(err)
		}
		m.Wait(id)
		got, _ = m.Run(id, run.GetNumber())
		if got.GetState() != studiov1.RunState_RUN_STATE_DONE || !strings.Contains(got.GetSteps()[1].GetSummary(), "2 rows") {
			t.Fatalf("run %d: %v", i, got)
		}
	}
	p, _ := rt.Project(id)
	_, rows, _, err := p.DB.Select(ctx, "SELECT count(*), sum(amount) FROM ledger.payable", 1)
	if err != nil || rows[0][0].(int64) != 2 {
		t.Fatalf("the destination holds %v (%v)", rows, err)
	}

	// The connection is kept with the project, without where it leads, and is there after the project is opened again.
	raw, _ := os.ReadFile(filepath.Join(dir, studio.ConnectionsFile))
	if strings.Contains(string(raw), dir) {
		t.Fatalf("the connections file holds a path: %s", raw)
	}
	rt.Forget(id)
	p, _ = rt.Project(id)
	if _, rows, _, err = p.DB.Select(ctx, "SELECT count(*) FROM ledger.payable", 1); err != nil || rows[0][0].(int64) != 2 {
		t.Fatalf("after opening again: %v (%v)", rows, err)
	}
	list, _ := rt.Connections(id)
	if len(list) != 1 || list[0].Problem != "" || !list[0].Write {
		t.Fatalf("connections: %v", list)
	}
}

func TestAConnectionThatCannotBeReachedDoesNotStopTheProjectOpening(t *testing.T) {
	rt, _, _, id := setup(t)
	dir, _ := rt.Store.Dir(id)
	rt.Forget(id)
	rt.Getenv = func(string) string { return "" }
	kept := `[{"name":"warehouse","kind":"postgres","secret":"WAREHOUSE_URL"}]`
	if err := os.WriteFile(filepath.Join(dir, studio.ConnectionsFile), []byte(kept), 0o644); err != nil {
		t.Fatal(err)
	}
	list, err := rt.Connections(id)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || !strings.Contains(list[0].Problem, "WAREHOUSE_URL is not set") {
		t.Fatalf("connections: %v", list)
	}
	rt.Getenv = func(string) string { return "postgres://user:hunter2@nowhere.invalid/db" }
	_, err = rt.Connect(context.Background(), id, studio.Connection{Name: "other", Kind: "postgres", Secret: "OTHER_URL"})
	if err == nil || strings.Contains(err.Error(), "hunter2") || strings.Contains(err.Error(), "nowhere.invalid") {
		t.Fatalf("connecting to nowhere: %v", err)
	}
}

func TestRowsAreReadFromAnAPIWithItsKeyKeptToItsOwnHost(t *testing.T) {
	rt, m, _, id := setup(t)
	ctx := context.Background()
	var asked []string
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.Method+" "+r.URL.RequestURI()+" "+r.Header.Get("X-Api-Key"))
		switch r.URL.Path {
		case "/v2/tickets":
			fmt.Fprintf(w, `{"data":{"items":[{"id":1,"account":"Acme","severity":"high"},{"id":2,"account":"Bolt","severity":"low"}]},"since":%q}`, r.URL.Query().Get("since"))
		case "/v2/elsewhere":
			http.Redirect(w, r, "http://other.invalid/steal", http.StatusFound)
		case "/v2/text":
			fmt.Fprint(w, "not json")
		default:
			http.Error(w, "no", http.StatusForbidden)
		}
	}))
	defer api.Close()
	rt.Getenv = func(name string) string {
		if name == "DESK_KEY" {
			return "s3cret-key"
		}
		return ""
	}
	for name, bad := range map[string]studio.Connection{
		"a key in the address": {Name: "desk", Kind: "api", URL: "https://user:pw@desk.example/v2"},
		"a key as the secret":  {Name: "desk", Kind: "api", URL: api.URL, Secret: "s3cret-key"},
		"a secret not set":     {Name: "desk", Kind: "api", URL: api.URL, Secret: "NOT_SET"},
		"to write":             {Name: "desk", Kind: "api", URL: api.URL, Write: true},
	} {
		if _, err := rt.Connect(ctx, id, bad); err == nil {
			t.Errorf("%s: connected", name)
		}
	}
	if _, err := rt.Connect(ctx, id, studio.Connection{Name: "desk", Kind: "api", URL: api.URL + "/v2", Secret: "DESK_KEY", Header: "X-Api-Key"}); err != nil {
		t.Fatal(err)
	}
	dir, _ := rt.Store.Dir(id)
	kept, _ := os.ReadFile(filepath.Join(dir, studio.ConnectionsFile))
	if strings.Contains(string(kept), "s3cret") || !strings.Contains(string(kept), "DESK_KEY") {
		t.Fatalf("kept: %s", kept)
	}

	fetch := func(path string) *studiov1.Workflow {
		return &studiov1.Workflow{Title: "Tickets", Parameters: []*studiov1.Parameter{{Name: "since", Kind: studiov1.ParameterKind_PARAMETER_KIND_TEXT, DefaultValue: "2026-12-01 & more"}},
			Steps: []*studiov1.Step{{Id: "pull", Title: "Pull tickets", Kind: &studiov1.Step_Fetch{Fetch: &studiov1.FetchStep{Connection: "desk", Path: path, Table: "tickets", Mode: studiov1.ImportMode_IMPORT_MODE_REPLACE, RowsAt: "data.items"}}}}}
	}
	run := func(path string) *studiov1.Run {
		t.Helper()
		if _, err := m.Save(ctx, id, fetch(path), ""); err != nil {
			t.Fatal(err)
		}
		r, err := m.Start(ctx, id, nil)
		if err != nil {
			t.Fatal(err)
		}
		m.Wait(id)
		got, _ := m.Run(id, r.GetNumber())
		return got
	}
	for i := 0; i < 2; i++ { // twice: replacing makes it repeatable
		got := run("/tickets?since={{since}}")
		if got.GetState() != studiov1.RunState_RUN_STATE_DONE || !strings.Contains(got.GetSteps()[0].GetSummary(), "2 rows") {
			t.Fatalf("run: %v", got)
		}
	}
	if last := asked[len(asked)-1]; last != "GET /v2/tickets?since=2026-12-01+%26+more s3cret-key" {
		t.Fatalf("the API was asked %q", last)
	}
	p, _ := rt.Project(id)
	_, rows, _, err := p.DB.Select(ctx, "SELECT count(*) FROM tickets WHERE severity = 'high'", 1)
	if err != nil || rows[0][0].(int64) != 1 {
		t.Fatalf("tickets: %v %v", rows, err)
	}
	if left, _ := filepath.Glob(filepath.Join(dir, ".fetched-*")); len(left) != 0 {
		t.Fatalf("what was fetched was left in the project: %v", left)
	}

	for path, want := range map[string]string{
		"/elsewhere":         "did not answer", // sent on to another host: refused, and the key does not follow
		"/text":              "did not answer in JSON",
		"/forbidden":         "answered 403",
		"/../admin":          "not a path under",
		"//other.invalid/x":  "not a path under",
		"/tickets?since=now": "", // control: fine
	} {
		got := run(path)
		if want == "" {
			if got.GetState() != studiov1.RunState_RUN_STATE_DONE {
				t.Errorf("%s: %v", path, got.GetSteps()[0].GetError())
			}
			continue
		}
		if e := got.GetSteps()[0].GetError(); !strings.Contains(e, want) || strings.Contains(e, "s3cret") {
			t.Errorf("%s: %q", path, e)
		}
	}
	for _, a := range asked {
		if strings.Contains(a, "steal") || strings.Contains(a, "admin") {
			t.Errorf("the API or another host was asked %q", a)
		}
	}
	audit, _ := rt.Store.Audit(id, 0)
	for _, e := range audit {
		if strings.Contains(e.Summary, "s3cret") {
			t.Fatalf("the audit trail holds the key: %v", e)
		}
	}
}
