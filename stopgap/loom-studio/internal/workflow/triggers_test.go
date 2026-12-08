package workflow_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/structpb"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// loads is a workflow of one step that needs nobody: load a file into a table.
func loads(triggers ...*studiov1.Trigger) *studiov1.Workflow {
	return &studiov1.Workflow{
		Title:      "Load",
		Parameters: []*studiov1.Parameter{{Name: "file", Kind: studiov1.ParameterKind_PARAMETER_KIND_FILE, Required: true}},
		Steps:      []*studiov1.Step{{Id: "load", Title: "Load", Kind: &studiov1.Step_Import{Import: &studiov1.ImportStep{File: "{{file}}", Table: "loaded", Mode: studiov1.ImportMode_IMPORT_MODE_APPEND}}}},
		Triggers:   triggers,
	}
}

func runs(t *testing.T, m *workflow.Manager, id string) []*studiov1.Run {
	t.Helper()
	m.Wait(id)
	list, err := m.Runs(id)
	if err != nil {
		t.Fatal(err)
	}
	return list
}

func TestASchedule(t *testing.T) {
	_, m, _, id := setup(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 7, 8, 0, 0, 0, time.Local) // a Monday
	m.SetClock(func() time.Time { return now })
	march, _ := structpb.NewStruct(map[string]any{"file": "march.csv"})
	every := &studiov1.Trigger{Id: "often", Enabled: true, Parameters: march, Kind: &studiov1.Trigger_Schedule{Schedule: &studiov1.ScheduleTrigger{EveryMinutes: 30}}}
	if _, err := m.Save(ctx, id, loads(every), ""); err != nil {
		t.Fatal(err)
	}
	m.Tick(ctx) // first seen: counts from now
	if n := len(runs(t, m, id)); n != 0 {
		t.Fatalf("%d runs when the trigger was first seen", n)
	}
	now = now.Add(29 * time.Minute)
	m.Tick(ctx)
	if n := len(runs(t, m, id)); n != 0 {
		t.Fatalf("%d runs after 29 minutes", n)
	}
	now = now.Add(time.Minute)
	m.Tick(ctx)
	m.Tick(ctx)
	list := runs(t, m, id)
	if len(list) != 1 || list[0].GetStartedBy() != "schedule" || list[0].GetState() != studiov1.RunState_RUN_STATE_DONE {
		t.Fatalf("runs after 30 minutes: %v", list)
	}

	// Once a day at a time, on weekdays; a time missed is made up the same day, once.
	daily := &studiov1.Trigger{Id: "morning", Enabled: true, Parameters: march, Kind: &studiov1.Trigger_Schedule{Schedule: &studiov1.ScheduleTrigger{At: "09:00", Weekdays: []uint32{1, 2, 3, 4, 5}}}}
	if _, err := m.Save(ctx, id, loads(daily), ""); err != nil {
		t.Fatal(err)
	}
	m.Tick(ctx) // 08:30 Monday, first seen
	now = time.Date(2026, 12, 7, 11, 15, 0, 0, time.Local)
	m.Tick(ctx)
	m.Tick(ctx)
	if n := len(runs(t, m, id)); n != 2 {
		t.Fatalf("%d runs after Monday's time passed", n)
	}
	now = time.Date(2026, 12, 12, 10, 0, 0, 0, time.Local) // Saturday
	m.Tick(ctx)
	if n := len(runs(t, m, id)); n != 2 {
		t.Fatalf("%d runs on a Saturday", n)
	}
	// Turned off and on again later in the day: nothing for the time already past.
	daily.Enabled = false
	m.Save(ctx, id, loads(daily), "")
	now = time.Date(2026, 12, 14, 8, 0, 0, 0, time.Local)
	m.Tick(ctx)
	daily.Enabled = true
	m.Save(ctx, id, loads(daily), "")
	now = time.Date(2026, 12, 14, 15, 0, 0, 0, time.Local)
	m.Tick(ctx)
	m.Tick(ctx)
	if n := len(runs(t, m, id)); n != 2 {
		t.Fatalf("%d runs after turning it on past its time", n)
	}
	now = time.Date(2026, 12, 15, 9, 0, 0, 0, time.Local)
	m.Tick(ctx)
	if n := len(runs(t, m, id)); n != 3 {
		t.Fatalf("%d runs the next morning", n)
	}
}

func TestANewFileStartsOneRun(t *testing.T) {
	rt, m, _, id := setup(t)
	ctx := context.Background()
	dir, _ := rt.Store.Dir(id)
	imports := filepath.Join(dir, project.ImportsDir)
	arrives := &studiov1.Trigger{Id: "arrives", Enabled: true, Kind: &studiov1.Trigger_File{File: &studiov1.FileTrigger{Pattern: "*.csv", Parameter: "file"}}}
	if _, err := m.Save(ctx, id, loads(arrives), ""); err != nil {
		t.Fatal(err)
	}
	m.Tick(ctx)
	m.Tick(ctx)
	if n := len(runs(t, m, id)); n != 0 {
		t.Fatalf("%d runs for files that were already there", n)
	}
	os.WriteFile(filepath.Join(imports, "may.csv"), []byte("id,amount,status\n9,1,new\n"), 0o644)
	os.WriteFile(filepath.Join(imports, "notes.txt"), []byte("not a csv"), 0o644)
	m.Tick(ctx) // seen once: it may still be being written
	if n := len(runs(t, m, id)); n != 0 {
		t.Fatalf("%d runs for a file seen once", n)
	}
	// Still changing: it waits.
	os.WriteFile(filepath.Join(imports, "may.csv"), []byte("id,amount,status\n9,1,new\n10,2,new\n"), 0o644)
	m.Tick(ctx)
	if n := len(runs(t, m, id)); n != 0 {
		t.Fatalf("%d runs for a file that changed between looks", n)
	}
	m.Tick(ctx)
	list := runs(t, m, id)
	if len(list) != 1 || list[0].GetStartedBy() != "a new file" || list[0].GetParameters().GetFields()["file"].GetStringValue() != "may.csv" || list[0].GetState() != studiov1.RunState_RUN_STATE_DONE {
		t.Fatalf("runs: %v", list)
	}
	for i := 0; i < 3; i++ {
		m.Tick(ctx)
	}
	if n := len(runs(t, m, id)); n != 1 {
		t.Fatalf("%d runs for one file", n)
	}

	// Across a restart the file is not run again: what the trigger did is kept in the project.
	again := workflow.NewManager(rt, nil)
	again.Tick(ctx)
	again.Tick(ctx)
	if n := len(runs(t, again, id)); n != 1 {
		t.Fatalf("%d runs after a restart", n)
	}
	audit, _ := rt.Store.Audit(id, 0)
	var fired bool
	for _, e := range audit {
		fired = fired || (e.Action == "trigger.fired" && e.Actor == "a new file" && e.Subject == "trigger arrives")
	}
	if !fired {
		t.Fatalf("the audit trail does not say the trigger started a run: %v", audit)
	}
}

func TestTriggersThatAreRefused(t *testing.T) {
	_, m, _, id := setup(t)
	ctx := context.Background()
	bad := loads(
		&studiov1.Trigger{Id: "a", Kind: &studiov1.Trigger_Schedule{Schedule: &studiov1.ScheduleTrigger{EveryMinutes: 5, At: "09:00"}}},
		&studiov1.Trigger{Id: "b", Kind: &studiov1.Trigger_Schedule{Schedule: &studiov1.ScheduleTrigger{At: "9am"}}},
		&studiov1.Trigger{Id: "c", Kind: &studiov1.Trigger_File{File: &studiov1.FileTrigger{Parameter: "nope"}}},
	)
	_, err := m.Save(ctx, id, bad, "")
	if err == nil {
		t.Fatal("bad triggers were kept")
	}
	for _, want := range []string{"not both", "not a time of day", "not a file parameter", `gives no value for "file"`} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("no %q in: %v", want, err)
		}
	}
}
