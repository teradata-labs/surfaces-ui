package workflow_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// channel stands in for a Slack or Teams incoming webhook and keeps what it was sent.
type channel struct {
	mu   sync.Mutex
	said []string
	url  string
}

func newChannel(t *testing.T) *channel {
	t.Helper()
	c := &channel{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body struct {
			Text string `json:"text"`
		}
		if r.URL.Path != "/hook/secret-token" || json.Unmarshal(raw, &body) != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		c.mu.Lock()
		c.said = append(c.said, body.Text)
		c.mu.Unlock()
	}))
	t.Cleanup(server.Close)
	c.url = server.URL + "/hook/secret-token"
	return c
}

func (c *channel) heard() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]string(nil), c.said...)
}

func TestACheckStopsQuietlyWhenCleanAndTellsPeopleWhenNot(t *testing.T) {
	rt, m, _, id := setup(t)
	team := newChannel(t)
	rt.Getenv = func(name string) string { return map[string]string{"TEAM_HOOK": team.url}[name] }
	ctx := studio.WithActor(context.Background(), "Dana")
	if _, err := rt.Connect(ctx, id, studio.Connection{Name: "team", Kind: "webhook", Secret: "TEAM_HOOK"}); err != nil {
		t.Fatal(err)
	}
	if _, err := rt.ChangeDatabase(ctx, id, "CREATE TABLE exceptions (order_id VARCHAR, customer VARCHAR)"); err != nil {
		t.Fatal(err)
	}
	flow := &studiov1.Workflow{Title: "Nightly check",
		Alerts: &studiov1.Alerts{Connection: "team", Waiting: true, Failed: true},
		Steps: []*studiov1.Step{
			{Id: "any", Title: "Anything wrong?", Kind: &studiov1.Step_Gate{Gate: &studiov1.GateStep{Sql: "SELECT 1 FROM exceptions", StopWhen: studiov1.GateWhen_GATE_WHEN_NO_ROWS, Because: "No exceptions today."}}},
			{Id: "tell", Title: "Tell the team", Kind: &studiov1.Step_Notify{Notify: &studiov1.NotifyStep{Connection: "team", Message: "The nightly check found {{found}} exceptions.", Sql: "SELECT count(*) AS found FROM exceptions"}}},
			{Id: "look", Title: "Look at them", Kind: &studiov1.Step_Review{Review: &studiov1.ReviewStep{Question: "Accept these?", Sql: "SELECT * FROM exceptions"}}},
		}}
	if _, err := m.Save(ctx, id, flow, ""); err != nil {
		t.Fatal(err)
	}

	// A clean night: the run is done at the gate, nobody is asked and nothing is said.
	run, _ := m.Start(ctx, id, nil)
	m.Wait(id)
	got, _ := m.Run(id, run.GetNumber())
	steps := got.GetSteps()
	if got.GetState() != studiov1.RunState_RUN_STATE_DONE || steps[0].GetState() != studiov1.RunState_RUN_STATE_DONE || !strings.Contains(steps[0].GetSummary(), "No exceptions today.") ||
		steps[1].GetState() != studiov1.RunState_RUN_STATE_SKIPPED || steps[2].GetState() != studiov1.RunState_RUN_STATE_SKIPPED {
		t.Fatalf("a clean night: %v", got)
	}
	if said := team.heard(); len(said) != 0 {
		t.Fatalf("a clean night said %v", said)
	}

	// A bad night: the team is told how many, then that the run waits for someone. No row's text is in either.
	if _, err := rt.ChangeDatabase(ctx, id, "INSERT INTO exceptions VALUES ('O-1', 'Northwind Logistics'), ('O-2', 'Summit Rail')"); err != nil {
		t.Fatal(err)
	}
	run, _ = m.Start(ctx, id, nil)
	ask := waiting(t, m, id, run.GetNumber(), "look").GetAsk()
	if _, err := m.Answer(ctx, id, run.GetNumber(), "look", ask.GetDigest(), true, ""); err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	said := strings.Join(team.heard(), "\n")
	if !strings.Contains(said, "The nightly check found 2 exceptions.") || !strings.Contains(said, `Invoices: run 2 is waiting for a person at the step "Look at them"`) || strings.Contains(said, "Northwind") {
		t.Fatalf("a bad night said:\n%s", said)
	}

	// A message may carry numbers only.
	flow.Steps[1].GetNotify().Sql = "SELECT customer AS found FROM exceptions"
	if _, err := m.Save(ctx, id, flow, ""); err != nil {
		t.Fatal(err)
	}
	run, _ = m.Start(ctx, id, nil)
	m.Wait(id)
	got, _ = m.Run(id, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_FAILED || !strings.Contains(got.GetSteps()[1].GetError(), "not a number") {
		t.Fatalf("a message with a name in it: %v", got)
	}
	said = strings.Join(team.heard(), "\n")
	if strings.Contains(said, "Northwind") || !strings.Contains(said, `run 3 failed at the step "Tell the team"`) {
		t.Fatalf("after the failure the team heard:\n%s", said)
	}

	// The webhook's address is in no file of the project and in no error.
	dir, _ := rt.Store.Dir(id)
	_ = filepath.WalkDir(dir, func(path string, d os.DirEntry, _ error) error {
		if d != nil && !d.IsDir() {
			if raw, _ := os.ReadFile(path); strings.Contains(string(raw), "secret-token") {
				t.Errorf("%s holds the webhook's address", path)
			}
		}
		return nil
	})
	rt.Getenv = func(string) string { return "https://127.0.0.1:1/hook/secret-token" }
	if err := rt.Notify(ctx, id, "team", "hello"); err == nil || strings.Contains(err.Error(), "secret-token") {
		t.Fatalf("an unreachable webhook gave: %v", err)
	}
	audit, _ := rt.Store.Audit(id, 200)
	sent := 0
	for _, a := range audit {
		if a.Action == "alert.sent" {
			sent++
		}
	}
	if sent != 2 {
		t.Fatalf("the audit trail has %d alerts sent, want 2", sent)
	}
}
