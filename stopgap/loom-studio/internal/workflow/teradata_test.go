package workflow_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/teradata/teradatatest"
)

func teradataConnection(f *teradatatest.Fake, write bool) studio.Connection {
	return studio.Connection{Name: "vantage", Kind: "teradata", URL: f.URL, System: "prod", User: "fde", Database: "sales", Secret: "TD_PASSWORD", Write: write}
}

func TestStatementsRunInsideTeradataOnlyAfterAPersonSeesThem(t *testing.T) {
	rt, m, _, id := setup(t)
	rt.Getenv = func(name string) string { return map[string]string{"TD_PASSWORD": "pw-123"}[name] }
	f := teradatatest.New(t, "fde", "pw-123")
	ctx := studio.WithActor(context.Background(), "Dana")
	script := "CREATE VOLATILE TABLE stage AS (SELECT * FROM sales.orders_raw) WITH DATA ON COMMIT PRESERVE ROWS;\nINSERT INTO sales.orders SELECT * FROM stage WHERE amount > 0;"
	flow := &studiov1.Workflow{Title: "Load orders", Steps: []*studiov1.Step{
		{Id: "load", Title: "Load checked orders", Kind: &studiov1.Step_Sql{Sql: &studiov1.SqlStep{Statements: script, Connection: "vantage"}}},
	}}
	if _, err := m.Save(ctx, id, flow, ""); err != nil {
		t.Fatal(err)
	}

	// Read only: the person is still asked, and after approval it is refused with nothing sent.
	if _, err := rt.Connect(ctx, id, teradataConnection(f, false)); err != nil {
		t.Fatal(err)
	}
	run, _ := m.Start(ctx, id, nil)
	ask := waiting(t, m, id, run.GetNumber(), "load").GetAsk()
	if !strings.Contains(ask.GetQuestion(), "inside Teradata (vantage)") || !strings.Contains(ask.GetDetail(), "INSERT INTO sales.orders") || !strings.Contains(ask.GetDetail(), "signed in as fde") || ask.GetSql() != "" {
		t.Fatalf("the approver was shown: %v", ask)
	}
	if len(f.Requests()) != 0 {
		t.Fatalf("statements were sent before anyone approved: %v", f.Requests())
	}
	if _, err := m.Answer(ctx, id, run.GetNumber(), "load", ask.GetDigest(), true, ""); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, _ := m.Run(id, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_FAILED || !strings.Contains(got.GetSteps()[0].GetError(), "read only") || len(f.Requests()) != 0 {
		t.Fatalf("on a read-only connection: %v, sent %v", got, f.Requests())
	}

	// Refused by the person: nothing is sent.
	if _, err := rt.Disconnect(ctx, id, "vantage"); err != nil {
		t.Fatal(err)
	}
	if _, err := rt.Connect(ctx, id, teradataConnection(f, true)); err != nil {
		t.Fatal(err)
	}
	run, _ = m.Start(ctx, id, nil)
	ask = waiting(t, m, id, run.GetNumber(), "load").GetAsk()
	if _, err := m.Answer(ctx, id, run.GetNumber(), "load", ask.GetDigest(), false, "not today"); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	if len(f.Requests()) != 0 {
		t.Fatalf("a refused step sent %v", f.Requests())
	}

	// Approved: both statements run, in order, on one session.
	f.Answer = func(r teradatatest.Request) teradatatest.Answer {
		if strings.HasPrefix(r.Query, "INSERT") {
			return teradatatest.Answer{Count: 42}
		}
		return teradatatest.Answer{}
	}
	run, _ = m.Start(ctx, id, nil)
	ask = waiting(t, m, id, run.GetNumber(), "load").GetAsk()
	if _, err := m.Answer(ctx, id, run.GetNumber(), "load", ask.GetDigest(), true, "month end"); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, _ = m.Run(id, run.GetNumber())
	sent := f.Requests()
	if got.GetState() != studiov1.RunState_RUN_STATE_DONE || len(sent) != 2 || sent[0].Session != sent[1].Session || !strings.HasPrefix(sent[0].Query, "CREATE VOLATILE") {
		t.Fatalf("approved run: %v, sent %v", got, sent)
	}
	if s := got.GetSteps()[0].GetSummary(); !strings.Contains(s, "2 statements") || !strings.Contains(s, "42 rows") {
		t.Fatalf("summary: %s", s)
	}

	// When a later statement fails, the run says how far it got and gives Teradata's own number.
	f.Answer = func(r teradatatest.Request) teradatatest.Answer {
		if strings.HasPrefix(r.Query, "INSERT") {
			return teradatatest.Answer{Error: "3807", Message: "Object 'sales.orders' does not exist."}
		}
		return teradatatest.Answer{}
	}
	run, _ = m.Start(ctx, id, nil)
	ask = waiting(t, m, id, run.GetNumber(), "load").GetAsk()
	if _, err := m.Answer(ctx, id, run.GetNumber(), "load", ask.GetDigest(), true, ""); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, _ = m.Run(id, run.GetNumber())
	if e := got.GetSteps()[0].GetError(); got.GetState() != studiov1.RunState_RUN_STATE_FAILED || !strings.Contains(e, "tatement 2 of 2") || !strings.Contains(e, "3807") {
		t.Fatalf("failed run: %v", got)
	}

	// The password is in no file of the project, and the audit trail names who approved.
	dir, _ := rt.Store.Dir(id)
	_ = filepath.WalkDir(dir, func(path string, d os.DirEntry, _ error) error {
		if d != nil && !d.IsDir() {
			if raw, _ := os.ReadFile(path); strings.Contains(string(raw), "pw-123") {
				t.Errorf("%s holds the password", path)
			}
		}
		return nil
	})
	audit, _ := rt.Store.Audit(id, 100)
	approved := false
	for _, a := range audit {
		approved = approved || (a.Action == "step.approved" && a.Actor == "Dana")
	}
	if !approved {
		t.Fatalf("the audit trail does not name the approver: %v", audit)
	}
}

func TestRowsComeOutOfTeradataAndGoIntoIt(t *testing.T) {
	rt, m, _, id := setup(t)
	rt.Getenv = func(name string) string { return map[string]string{"TD_PASSWORD": "pw-123"}[name] }
	f := teradatatest.New(t, "fde", "pw-123")
	f.Answer = func(r teradatatest.Request) teradatatest.Answer {
		if strings.HasPrefix(r.Query, "SELECT") {
			return teradatatest.Answer{Columns: []string{"account_id", "arr"}, Rows: [][]any{{"A-1", 1200}, {"A-2", 300}, {"A-3", 90}}}
		}
		return teradatatest.Answer{}
	}
	ctx := studio.WithActor(context.Background(), "Dana")
	if _, err := rt.Connect(ctx, id, teradataConnection(f, true)); err != nil {
		t.Fatal(err)
	}
	flow := &studiov1.Workflow{Title: "Score accounts", Steps: []*studiov1.Step{
		{Id: "read", Title: "Read accounts", Kind: &studiov1.Step_Fetch{Fetch: &studiov1.FetchStep{Connection: "vantage", Sql: "SELECT account_id, arr FROM sales.accounts", Table: "accounts", Mode: studiov1.ImportMode_IMPORT_MODE_REPLACE}}},
		{Id: "send", Title: "Send the large ones back", Kind: &studiov1.Step_Copy{Copy: &studiov1.CopyStep{Sql: "SELECT account_id, arr FROM accounts WHERE arr >= 300 ORDER BY account_id", Connection: "vantage", Table: "sales.large_accounts", Mode: studiov1.ImportMode_IMPORT_MODE_REPLACE}}},
	}}
	if _, err := m.Save(ctx, id, flow, ""); err != nil {
		t.Fatal(err)
	}
	run, err := m.Start(ctx, id, nil)
	if err != nil {
		t.Fatal(err)
	}
	ask := waiting(t, m, id, run.GetNumber(), "send").GetAsk()
	if !strings.Contains(ask.GetDetail(), "must already be there") || !strings.Contains(ask.GetDetail(), "not as one transaction") {
		t.Fatalf("the approver was shown: %v", ask)
	}
	p, _ := rt.Project(id)
	if _, rows, _, err := p.DB.Select(ctx, "SELECT count(*) FROM accounts", 1); err != nil || rows[0][0].(int64) != 3 {
		t.Fatalf("the project holds %v (%v)", rows, err)
	}
	if _, err := m.Answer(ctx, id, run.GetNumber(), "send", ask.GetDigest(), true, ""); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, _ := m.Run(id, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_DONE || !strings.Contains(got.GetSteps()[1].GetSummary(), "2 rows") {
		t.Fatalf("run: %v", got)
	}
	sent := f.Requests()
	last := sent[len(sent)-1]
	if sent[len(sent)-2].Query != `DELETE FROM "sales"."large_accounts"` || last.Query != `INSERT INTO "sales"."large_accounts" ("account_id", "arr") VALUES (?, ?)` || len(last.Params) != 2 || last.Params[0][0] != "A-1" {
		t.Fatalf("sent %v", sent)
	}

	// Columns keep the query's order, and a query with no rows empties the table instead of failing.
	if cols, _, _, err := p.DB.Select(ctx, "SELECT * FROM accounts", 1); err != nil || strings.Join(cols, ",") != "account_id,arr" {
		t.Fatalf("columns %v (%v)", cols, err)
	}
	f.Answer = func(r teradatatest.Request) teradatatest.Answer {
		if strings.HasPrefix(r.Query, "SELECT") {
			return teradatatest.Answer{Columns: []string{"account_id", "arr"}}
		}
		return teradatatest.Answer{}
	}
	flow.Steps = flow.Steps[:1]
	if _, err := m.Save(ctx, id, flow, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Start(ctx, id, nil); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	if _, rows, _, err := p.DB.Select(ctx, "SELECT count(*) FROM accounts", 1); err != nil || rows[0][0].(int64) != 0 {
		t.Fatalf("after a query with no rows the project holds %v (%v)", rows, err)
	}

	// A query that would change Teradata is not accepted as a read.
	flow.Steps[0].GetFetch().Sql = "DELETE FROM sales.accounts"
	if _, err := m.Save(ctx, id, flow, ""); err == nil {
		t.Fatal("a fetch that deletes was accepted")
	}
}
