package workflow_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// fakeServices stands in for the project's programs: it doubles every amount it is handed.
type fakeServices struct {
	path string
	got  map[string]any
	fail error
}

func (f *fakeServices) Call(_ context.Context, _, _, path string, body any) ([]byte, error) {
	if f.fail != nil {
		return nil, f.fail
	}
	raw, _ := json.Marshal(body)
	_ = json.Unmarshal(raw, &f.got)
	f.path = path
	rows := []map[string]any{}
	for _, r := range f.got["rows"].([]any) {
		row := r.(map[string]any)
		rows = append(rows, map[string]any{"id": row["id"], "doubled": row["amount"].(float64) * 2})
	}
	return json.Marshal(map[string]any{"rows": rows})
}

func scoring() *studiov1.Workflow {
	return &studiov1.Workflow{Title: "Score invoices",
		Parameters: []*studiov1.Parameter{{Name: "file", Label: "File", Kind: studiov1.ParameterKind_PARAMETER_KIND_FILE, Required: true}},
		Steps: []*studiov1.Step{
			{Id: "load", Title: "Load", Kind: &studiov1.Step_Import{Import: &studiov1.ImportStep{File: "{{file}}", Table: "invoices", Mode: studiov1.ImportMode_IMPORT_MODE_REPLACE}}},
			{Id: "score", Title: "Score", Kind: &studiov1.Step_Service{Service: &studiov1.ServiceStep{Service: "scorer", Path: "/score",
				Sql: "SELECT id, amount FROM invoices ORDER BY id", Table: "scores", Mode: studiov1.ImportMode_IMPORT_MODE_REPLACE}}},
		}}
}

func TestAStepHandsRowsToAServiceAndLoadsWhatItAnswers(t *testing.T) {
	rt, m, _, id := setup(t)
	services := &fakeServices{}
	m.SetServices(services)
	ctx := context.Background()
	// The table is there already, with its columns in another order than the service answers them in.
	if _, err := rt.ChangeDatabase(ctx, id, "CREATE TABLE scores (id BIGINT PRIMARY KEY, note VARCHAR, doubled BIGINT)"); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Save(ctx, id, scoring(), ""); err != nil {
		t.Fatal(err)
	}
	run, err := m.Start(ctx, id, params(t, map[string]any{"file": "march.csv"}))
	if err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, _ := m.Run(id, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_DONE {
		t.Fatalf("run: %v", got)
	}
	// What the run keeps of the step is counts, never what a row said.
	if summary := got.GetSteps()[1].GetSummary(); !strings.Contains(summary, "3 rows") || strings.Contains(summary, "250") {
		t.Errorf("summary: %q", summary)
	}
	if services.path != "/score" || services.got["parameters"].(map[string]any)["file"] != "march.csv" || len(services.got["rows"].([]any)) != 3 {
		t.Errorf("the service was sent %v at %q", services.got, services.path)
	}
	p, _ := rt.Project(id)
	_, rows, _, err := p.DB.Select(ctx, "SELECT id, doubled FROM scores ORDER BY id", 10)
	if err != nil || len(rows) != 3 {
		t.Fatalf("scores: %v %v", rows, err)
	}
	if doubled, _ := rows[1][1].(int64); doubled != 500 {
		if f, _ := rows[1][1].(float64); f != 500 {
			t.Errorf("the second score is %v", rows[1][1])
		}
	}

	// A service a person has not approved is refused by what runs it; the run fails with its words and loads nothing.
	services.fail = errors.New("the service scorer waits for a person to read its code and approve it")
	run, err = m.Start(ctx, id, params(t, map[string]any{"file": "april.csv"}))
	if err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, _ = m.Run(id, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_FAILED || !strings.Contains(got.GetSteps()[1].GetError(), "approve") {
		t.Fatalf("run: %v", got)
	}
	if _, rows, _, _ := p.DB.Select(ctx, "SELECT count(*) FROM scores", 1); rows[0][0].(int64) != 3 {
		t.Errorf("scores changed: %v", rows)
	}
}

func TestAServiceStepThatIsWrongIsRefused(t *testing.T) {
	_, m, _, id := setup(t)
	bad := scoring()
	bad.Steps[1].GetService().Service = ""
	bad.Steps[1].GetService().Path = "run?x=1"
	bad.Steps[1].GetService().Mode = studiov1.ImportMode_IMPORT_MODE_UNSPECIFIED
	_, err := m.Save(context.Background(), id, bad, "")
	var invalid *workflow.Refused
	if !errors.As(err, &invalid) || len(invalid.Problems) != 3 {
		t.Fatalf("refused with %v", err)
	}
}
