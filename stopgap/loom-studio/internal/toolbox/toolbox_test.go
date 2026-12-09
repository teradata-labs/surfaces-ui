package toolbox_test

import (
	"context"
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
	"github.com/teradata-labs/loom-studio/internal/toolbox"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

func TestEveryRecipeThatComesWithStudioCanBeApplied(t *testing.T) {
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rt := studio.NewRuntime(store, app.OpenDatabase)
	t.Cleanup(rt.Close)
	flows := workflow.NewManager(rt, nil)
	box := toolbox.New(rt, flows)
	recipes, err := box.Recipes("")
	if err != nil {
		t.Fatal(err)
	}
	if len(recipes) == 0 {
		t.Fatal("no recipes came with Studio")
	}
	known := map[string]bool{}
	for _, i := range toolbox.Ingredients() {
		known[i.GetId()] = true
	}
	ctx := studio.WithActor(context.Background(), "Dana")
	for _, r := range recipes {
		if r.GetTitle() == "" || r.GetProblem() == "" || len(r.GetIngredients()) == 0 || r.GetWorkflow() != nil {
			t.Errorf("%s: listed as %v", r.GetId(), r)
		}
		for _, i := range r.GetIngredients() {
			if !known[i] {
				t.Errorf("%s uses %q, which is not an ingredient", r.GetId(), i)
			}
		}
		p, err := store.Create("Try "+r.GetId(), "")
		if err != nil {
			t.Fatal(err)
		}
		w, err := box.Apply(ctx, p.ID, r.GetId())
		if err != nil {
			t.Fatalf("%s: %v", r.GetId(), err)
		}
		if w.GetVersion() != 1 || len(w.GetSteps()) == 0 {
			t.Errorf("%s: workflow %v", r.GetId(), w)
		}
		if notes, _ := store.Context(p.ID); strings.TrimSpace(notes) == "" {
			t.Errorf("%s gave the project no notes", r.GetId())
		}
		// Every query a review step shows must run on the tables the recipe made.
		open, _ := rt.Project(p.ID)
		for _, s := range w.GetSteps() {
			if sql := s.GetReview().GetSql(); sql != "" {
				if _, _, _, err := open.DB.Select(ctx, sql, 1); err != nil {
					t.Errorf("%s, step %s: %v", r.GetId(), s.GetId(), err)
				}
			}
			// So must a gate's query, a comparison's side that reads the project, and the statements of a step
			// that changes the project's own database.
			selects := []string{s.GetGate().GetSql()}
			for _, side := range []*studiov1.CompareSide{s.GetCompare().GetLeft(), s.GetCompare().GetRight()} {
				if side.GetConnection() == "" && !strings.Contains(side.GetSql(), "source.") {
					selects = append(selects, side.GetSql())
				}
			}
			for _, sql := range selects {
				if sql == "" {
					continue
				}
				if _, _, _, err := open.DB.Select(ctx, sql, 1); err != nil {
					t.Errorf("%s, step %s: %v", r.GetId(), s.GetId(), err)
				}
			}
			if sql := s.GetSql(); sql != nil && sql.GetConnection() == "" {
				if _, err := open.DB.Change(ctx, sql.GetStatements()); err != nil {
					t.Errorf("%s, step %s: %v", r.GetId(), s.GetId(), err)
				}
			}
		}
	}
}

func TestAProjectIsKeptAsARecipeWithoutItsRows(t *testing.T) {
	store, _ := project.NewStore(t.TempDir())
	rt := studio.NewRuntime(store, app.OpenDatabase)
	t.Cleanup(rt.Close)
	flows := workflow.NewManager(rt, nil)
	box := toolbox.New(rt, flows)
	ctx := context.Background()
	p, _ := store.Create("Acme invoices", "")
	if _, err := box.Apply(ctx, p.ID, "documents-to-table"); err != nil {
		t.Fatal(err)
	}
	open, _ := rt.Project(p.ID)
	if _, err := open.DB.Exec(ctx, []studio.Statement{{SQL: "INSERT INTO documents (id, source_file, vendor) VALUES (?, ?, ?)", Args: []any{1, "a.txt", "Secret Vendor Ltd"}}}); err != nil {
		t.Fatal(err)
	}
	if _, err := box.Save(ctx, p.ID, "Bad Id", "x", ""); err == nil {
		t.Fatal("a bad id was taken")
	}
	kept, err := box.Save(ctx, p.ID, "invoice-intake", "Invoice intake", "Invoices arrive as files.")
	if err != nil {
		t.Fatal(err)
	}
	if !kept.GetSavedHere() || kept.GetWorkflow().GetVersion() != 0 {
		t.Fatalf("kept: %v", kept)
	}
	raw, err := os.ReadFile(filepath.Join(store.Root(), toolbox.Dir, "invoice-intake.json"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "Secret Vendor") {
		t.Fatal("the recipe holds a row of the project it was made from")
	}
	// It is listed, is not taken for a project, and makes the same table in the next project.
	if list, _ := store.List(); len(list) != 1 {
		t.Fatalf("projects: %v", list)
	}
	next, _ := store.Create("Next customer", "")
	if _, err := box.Apply(ctx, next.ID, "invoice-intake"); err != nil {
		t.Fatal(err)
	}
	other, _ := rt.Project(next.ID)
	_, rows, _, err := other.DB.Select(ctx, "SELECT count(*) FROM documents", 1)
	if err != nil || rows[0][0].(int64) != 0 {
		t.Fatalf("the next project's table: %v %v", rows, err)
	}
	if _, err := other.DB.Exec(ctx, []studio.Statement{{SQL: "INSERT INTO documents (id, source_file) VALUES (1, 'b.txt')"}}); err != nil {
		t.Fatalf("the kept table lost its shape: %v", err)
	}
	_, rows, _, _ = other.DB.Select(ctx, "SELECT status FROM documents", 1)
	if rows[0][0] != "new" {
		t.Errorf("the kept table lost the default of status: %v", rows[0][0])
	}
}

func TestTheFileToDatabaseRecipeSendsOnlyRowsThatPass(t *testing.T) {
	store, _ := project.NewStore(t.TempDir())
	rt := studio.NewRuntime(store, app.OpenDatabase)
	t.Cleanup(rt.Close)
	flows := workflow.NewManager(rt, nil)
	box := toolbox.New(rt, flows)
	ctx := studio.WithActor(context.Background(), "Dana")
	p, _ := store.Create("Orders", "")
	dir, _ := store.Dir(p.ID)
	imports := filepath.Join(dir, project.ImportsDir)
	os.MkdirAll(imports, 0o755)
	os.WriteFile(filepath.Join(imports, "orders.csv"), []byte("order_id,customer,amount,order_date\nA1,Acme,100,2026-11-01\nA2,Bolt,-5,2026-11-02\nA3,Cara,40,2026-11-03\nA3,Cara,40,2026-11-03\n,Dune,10,2026-11-04\nA4,Eve,75,2026-11-05\n"), 0o644)
	dest, err := app.OpenDatabase(filepath.Join(imports, "erp.duckdb"))
	if err != nil {
		t.Fatal(err)
	}
	dest.Close()
	if _, err := box.Apply(ctx, p.ID, "file-to-database"); err != nil {
		t.Fatal(err)
	}
	if _, err := rt.Connect(ctx, p.ID, studio.Connection{Name: "destination", Kind: "duckdb", File: "erp.duckdb", Write: true}); err != nil {
		t.Fatal(err)
	}
	params, _ := structpb.NewStruct(map[string]any{"file": "orders.csv"})
	run, err := flows.Start(ctx, p.ID, params)
	if err != nil {
		t.Fatal(err)
	}
	for _, step := range []string{"look", "send"} {
		var ask *studiov1.Ask
		for i := 0; i < 500 && ask == nil; i++ {
			got, _ := flows.Run(p.ID, run.GetNumber())
			for _, s := range got.GetSteps() {
				if s.GetStepId() == step && s.GetState() == studiov1.RunState_RUN_STATE_WAITING {
					ask = s.GetAsk()
				}
			}
			if got.GetEndedAt() != "" {
				t.Fatalf("the run ended before %s: %v", step, got)
			}
			time.Sleep(10 * time.Millisecond)
		}
		if ask == nil {
			t.Fatalf("the run never waited on %s", step)
		}
		if _, err := flows.Answer(ctx, p.ID, run.GetNumber(), step, ask.GetDigest(), true, ""); err != nil {
			t.Fatal(err)
		}
	}
	flows.Wait(p.ID)
	got, _ := flows.Run(p.ID, run.GetNumber())
	if got.GetState() != studiov1.RunState_RUN_STATE_DONE {
		t.Fatalf("run: %v", got)
	}
	open, _ := rt.Project(p.ID)
	_, rows, _, err := open.DB.Select(ctx, "SELECT order_id FROM destination.orders ORDER BY order_id", 10)
	if err != nil || len(rows) != 2 || rows[0][0] != "A1" || rows[1][0] != "A4" {
		t.Fatalf("the destination holds %v (%v)", rows, err)
	}
	_, rows, _, _ = open.DB.Select(ctx, "SELECT count(*) FROM incoming_problems", 1)
	if rows[0][0].(int64) != 4 {
		t.Fatalf("%v rows were set aside", rows[0][0])
	}
}
