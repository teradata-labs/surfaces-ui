package workflow_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/project"
)

func TestDocumentsAreReadIntoPassagesAndOnlyNewOnesTheNextTime(t *testing.T) {
	rt, m, _, id := setup(t)
	ctx := context.Background()
	dir, _ := rt.Store.Dir(id)
	put := func(name, from string) {
		raw, err := os.ReadFile(filepath.Join("..", "documents", "testdata", from))
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, project.ImportsDir, name), raw, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	put("policy.pdf", "policy.pdf")
	put("scanned.pdf", "scan.pdf")
	os.WriteFile(filepath.Join(dir, project.ImportsDir, "faq.md"), []byte("# Questions\n\nA gift card never expires."), 0o644)
	flow := &studiov1.Workflow{Title: "Read documents", Steps: []*studiov1.Step{
		{Id: "read", Title: "Read", Kind: &studiov1.Step_Passages{Passages: &studiov1.PassagesStep{Table: "passages", Mode: studiov1.ImportMode_IMPORT_MODE_APPEND, Chars: 400, Overlap: 60}}},
	}}
	if _, err := m.Save(ctx, id, flow, ""); err != nil {
		t.Fatal(err)
	}
	run := func() *studiov1.StepRun {
		r, err := m.Start(ctx, id, nil)
		if err != nil {
			t.Fatal(err)
		}
		m.Wait(id)
		got, _ := m.Run(id, r.GetNumber())
		if got.GetState() != studiov1.RunState_RUN_STATE_DONE {
			t.Fatalf("run: %v", got)
		}
		return got.GetSteps()[0]
	}
	// The CSV files of the test project are data, not documents, and are left alone; the scan is named, not guessed at.
	summary := run().GetSummary()
	if !strings.Contains(summary, "from 2 documents") || !strings.Contains(summary, "scanned.pdf") || strings.Contains(summary, "march.csv") {
		t.Errorf("summary: %s", summary)
	}
	// What a document says is not in what the run keeps.
	if strings.Contains(summary, "gift card") {
		t.Errorf("the summary holds text of a document: %s", summary)
	}
	p, _ := rt.Project(id)
	_, rows, _, err := p.DB.Select(ctx, "SELECT source_file, count(*), max(page), max(chars), min(passage_id) FROM passages GROUP BY 1 ORDER BY 1", 10)
	if err != nil || len(rows) != 2 {
		t.Fatalf("%v %v", rows, err)
	}
	if rows[0][0] != "faq.md" || rows[0][1].(int64) != 1 || rows[1][0] != "policy.pdf" || rows[1][1].(int64) < 4 || rows[1][2].(int64) != 2 || rows[1][3].(int64) > 400 || rows[1][4] != "policy.pdf#1" {
		t.Errorf("passages: %v", rows)
	}
	if _, found, _, _ := p.DB.Select(ctx, "SELECT page FROM passages WHERE text LIKE '%Delivery to Germany takes two working days.%'", 5); len(found) == 0 || found[0][0].(int64) != 2 {
		t.Errorf("a sentence of page 2 was found at %v", found)
	}
	before := rows[1][1].(int64)

	// The next run reads only what is new.
	os.WriteFile(filepath.Join(dir, project.ImportsDir, "hours.txt"), []byte("Open Monday to Friday."), 0o644)
	summary = run().GetSummary()
	if !strings.Contains(summary, "from 1 document ") || !strings.Contains(summary, "Read before and left as they are: 2.") {
		t.Errorf("summary: %s", summary)
	}
	_, rows, _, _ = p.DB.Select(ctx, "SELECT count(*) FROM passages WHERE source_file = 'policy.pdf'", 1)
	if rows[0][0].(int64) != before {
		t.Errorf("the PDF was read twice: %v passages", rows[0][0])
	}
	if s := run().GetSummary(); !strings.Contains(s, "no new documents") {
		t.Errorf("summary: %s", s)
	}
}
