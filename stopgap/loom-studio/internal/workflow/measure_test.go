package workflow_test

import (
	"context"
	"fmt"
	"strings"
	"testing"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/teradata/teradatatest"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// finish saves a workflow, runs it to its end and returns the run.
func finish(t *testing.T, m *workflow.Manager, id string, flow *studiov1.Workflow) *studiov1.Run {
	t.Helper()
	ctx := studio.WithActor(context.Background(), "Dana")
	if _, err := m.Save(ctx, id, flow, ""); err != nil {
		t.Fatal(err)
	}
	run, err := m.Start(ctx, id, nil)
	if err != nil {
		t.Fatal(err)
	}
	m.Wait(id)
	got, err := m.Run(id, run.GetNumber())
	if err != nil {
		t.Fatal(err)
	}
	return got
}

func cells(t *testing.T, rt *studio.Runtime, id, sql string) string {
	t.Helper()
	p, _ := rt.Project(id)
	_, rows, _, err := p.DB.Select(context.Background(), sql, 100)
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, row := range rows {
		parts := make([]string, len(row))
		for i, v := range row {
			parts[i] = fmt.Sprint(v)
		}
		out = append(out, strings.Join(parts, "|"))
	}
	return strings.Join(out, "\n")
}

func TestATableOfTheProjectIsProfiledWithoutItsText(t *testing.T) {
	rt, m, _, id := setup(t)
	ctx := context.Background()
	if _, err := rt.ChangeDatabase(ctx, id, "CREATE TABLE people (id INTEGER PRIMARY KEY, name VARCHAR, joined DATE, spend DOUBLE); INSERT INTO people VALUES (1, 'Ada Lovelace', DATE '2024-01-05', 120.5), (2, 'Grace', DATE '2025-03-01', NULL), (3, NULL, DATE '2024-01-05', 40), (4, 'Grace', NULL, 40)"); err != nil {
		t.Fatal(err)
	}
	got := finish(t, m, id, &studiov1.Workflow{Title: "Look", Steps: []*studiov1.Step{
		{Id: "measure", Title: "Measure", Kind: &studiov1.Step_Profile{Profile: &studiov1.ProfileStep{Table: "people", Into: "people_profile"}}},
	}})
	if got.GetState() != studiov1.RunState_RUN_STATE_DONE || !strings.Contains(got.GetSteps()[0].GetSummary(), "4 columns") || !strings.Contains(got.GetSteps()[0].GetSummary(), "4 rows") {
		t.Fatalf("run: %v", got)
	}
	want := "id|4|0|4|1|4|<nil>|<nil>\njoined|4|1|2|2024-01-05|2025-03-01|<nil>|<nil>\nname|4|1|2|<nil>|<nil>|5|12\nspend|4|1|2|40.0|120.5|<nil>|<nil>"
	if have := cells(t, rt, id, "SELECT column_name, row_count, null_count, distinct_count, min_value, max_value, min_length, max_length FROM people_profile ORDER BY column_name"); have != want {
		t.Fatalf("profile:\n%s\nwant:\n%s", have, want)
	}
	if all := cells(t, rt, id, "SELECT * FROM people_profile"); strings.Contains(all, "Ada") || strings.Contains(all, "Grace") {
		t.Fatalf("the profile holds a name: %s", all)
	}
	// Run again: the measures are replaced, not added to.
	finish(t, m, id, &studiov1.Workflow{Title: "Look", Steps: []*studiov1.Step{
		{Id: "measure", Title: "Measure", Kind: &studiov1.Step_Profile{Profile: &studiov1.ProfileStep{Table: "people", Into: "people_profile"}}},
	}})
	if n := cells(t, rt, id, "SELECT count(*) FROM people_profile"); n != "4" {
		t.Fatalf("after a second run the profile has %s rows", n)
	}
}

func TestTwoResultsAreComparedAndTheDifferencesWritten(t *testing.T) {
	rt, m, _, id := setup(t)
	ctx := context.Background()
	if _, err := rt.ChangeDatabase(ctx, id, `CREATE TABLE source_days (day DATE, orders BIGINT, revenue DOUBLE);
INSERT INTO source_days VALUES (DATE '2026-12-01', 10, 1000.00), (DATE '2026-12-02', 12, 1300.50), (DATE '2026-12-03', 9, 870.25);
CREATE TABLE target_days (day DATE, orders BIGINT, revenue DOUBLE);
INSERT INTO target_days VALUES (DATE '2026-12-01', 10, 1000.004), (DATE '2026-12-02', 11, 1300.50), (DATE '2026-12-04', 3, 90)`); err != nil {
		t.Fatal(err)
	}
	compare := &studiov1.CompareStep{
		Left:  &studiov1.CompareSide{Sql: "SELECT day, orders, revenue FROM source_days", Label: "source"},
		Right: &studiov1.CompareSide{Sql: "SELECT day, orders, revenue FROM target_days", Label: "target"},
		Keys:  []string{"day"}, Into: "day_differences", Tolerance: 0.01,
	}
	flow := &studiov1.Workflow{Title: "Reconcile", Steps: []*studiov1.Step{{Id: "compare", Title: "Compare", Kind: &studiov1.Step_Compare{Compare: compare}}}}
	got := finish(t, m, id, flow)
	if s := got.GetSteps()[0].GetSummary(); got.GetState() != studiov1.RunState_RUN_STATE_DONE || !strings.Contains(s, "1 values differ") || !strings.Contains(s, "1 rows are only in source") || !strings.Contains(s, "1 only in target") {
		t.Fatalf("run: %v", got)
	}
	want := "2026-12-02|orders|12|11|values differ\n2026-12-03|<nil>|<nil>|<nil>|only in source\n2026-12-04|<nil>|<nil>|<nil>|only in target"
	if have := cells(t, rt, id, "SELECT day, column_name, left_value, right_value, difference FROM day_differences ORDER BY day"); have != want {
		t.Fatalf("differences:\n%s\nwant:\n%s", have, want)
	}
	// The scratch tables of the two sides are not left behind.
	if left := cells(t, rt, id, "SELECT count(*) FROM information_schema.tables WHERE table_name LIKE 'day_differences__%'"); left != "0" {
		t.Fatalf("%s scratch tables were left", left)
	}

	// Made to agree, the step says so and writes no rows.
	if _, err := rt.ChangeDatabase(ctx, id, "DELETE FROM target_days; INSERT INTO target_days SELECT * FROM source_days"); err != nil {
		t.Fatal(err)
	}
	got = finish(t, m, id, flow)
	if s := got.GetSteps()[0].GetSummary(); !strings.Contains(s, "Source and target agree") || cells(t, rt, id, "SELECT count(*) FROM day_differences") != "0" {
		t.Fatalf("when they agree: %s", s)
	}

	// A key that one side lacks, and no key at all, are refused.
	compare.Keys = []string{"region"}
	if got = finish(t, m, id, flow); got.GetState() != studiov1.RunState_RUN_STATE_FAILED || !strings.Contains(got.GetSteps()[0].GetError(), `key column "region"`) {
		t.Fatalf("a missing key: %v", got)
	}
	compare.Keys = nil
	if _, err := m.Save(studio.WithActor(ctx, "Dana"), id, flow, ""); err == nil {
		t.Fatal("a comparison with no key was accepted")
	}
}

func TestTeradataIsProfiledAndComparedWithTheProject(t *testing.T) {
	rt, m, _, id := setup(t)
	rt.Getenv = func(name string) string { return map[string]string{"TD_PASSWORD": "pw-123"}[name] }
	f := teradatatest.New(t, "fde", "pw-123")
	f.Answer = func(r teradatatest.Request) teradatatest.Answer {
		switch {
		case strings.HasSuffix(r.Query, "WHERE 1 = 0"):
			return teradatatest.Answer{Columns: []string{"order_id", "amount", "order_date", "notes"}, Types: []string{"VARCHAR", "DECIMAL", "DATE", "JSON"}}
		case strings.Contains(r.Query, "CHARACTER_LENGTH"):
			// rows; order_id: filled, distinct, shortest, longest; amount and order_date: filled, distinct, min, max; notes: filled.
			return teradatatest.Answer{Columns: []string{"a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n"},
				Rows: [][]any{{5000000000, 5000000000, 5000000000, 8, 12, 4999999990, 31000, "-5.00", "99000.00", 5000000000, 730, "2024-01-01", "2026-12-07", 12}}}
		case strings.HasPrefix(r.Query, "SELECT order_date"):
			return teradatatest.Answer{Columns: []string{"order_date", "orders"}, Rows: [][]any{{"2026-12-01", 10}, {"2026-12-02", 12}}}
		}
		return teradatatest.Answer{}
	}
	ctx := studio.WithActor(context.Background(), "Dana")
	if _, err := rt.Connect(ctx, id, teradataConnection(f, false)); err != nil {
		t.Fatal(err)
	}
	if _, err := rt.ChangeDatabase(ctx, id, "CREATE TABLE loaded (order_date DATE, orders BIGINT); INSERT INTO loaded VALUES (DATE '2026-12-01', 10), (DATE '2026-12-02', 13)"); err != nil {
		t.Fatal(err)
	}
	got := finish(t, m, id, &studiov1.Workflow{Title: "Check the load", Steps: []*studiov1.Step{
		{Id: "measure", Title: "Measure", Kind: &studiov1.Step_Profile{Profile: &studiov1.ProfileStep{Connection: "vantage", Table: "sales.orders", Into: "orders_profile"}}},
		{Id: "compare", Title: "Compare", Kind: &studiov1.Step_Compare{Compare: &studiov1.CompareStep{
			Left:  &studiov1.CompareSide{Connection: "vantage", Sql: "SELECT order_date, CAST(COUNT(*) AS BIGINT) AS orders FROM sales.orders GROUP BY 1", Label: "Teradata"},
			Right: &studiov1.CompareSide{Sql: "SELECT order_date, orders FROM loaded", Label: "the file"},
			Keys:  []string{"order_date"}, Into: "load_differences"}}},
	}})
	if got.GetState() != studiov1.RunState_RUN_STATE_DONE || !strings.Contains(got.GetSteps()[0].GetSummary(), "5000000000 rows") {
		t.Fatalf("run: %v", got)
	}
	want := "amount|10|31000|-5.00|99000.00|<nil>|<nil>\nnotes|4999999988|<nil>|<nil>|<nil>|<nil>|<nil>\norder_date|0|730|2024-01-01|2026-12-07|<nil>|<nil>\norder_id|0|5000000000|<nil>|<nil>|8|12"
	if have := cells(t, rt, id, "SELECT column_name, null_count, distinct_count, min_value, max_value, min_length, max_length FROM orders_profile ORDER BY column_name"); have != want {
		t.Fatalf("profile:\n%s\nwant:\n%s", have, want)
	}
	if have := cells(t, rt, id, "SELECT order_date, column_name, left_value, right_value, difference FROM load_differences"); have != "2026-12-02|orders|12|13|values differ" {
		t.Fatalf("differences: %s", have)
	}
	// Measuring asked Teradata for counts, ends and lengths only, with every name quoted.
	for _, r := range f.Requests() {
		if strings.Contains(r.Query, "CHARACTER_LENGTH") && (!strings.Contains(r.Query, `FROM "sales"."orders"`) || strings.Contains(r.Query, `MIN("order_id")`) || strings.Contains(r.Query, `MIN("notes")`)) {
			t.Fatalf("the measuring statement: %s", r.Query)
		}
	}
}
