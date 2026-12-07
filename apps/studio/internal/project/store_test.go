package project

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCreateListAndDir(t *testing.T) {
	s, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	a, err := s.Create("Customer follow-ups!", "Who to call this week")
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.Create("Customer follow-ups!", "")
	if err != nil {
		t.Fatal(err)
	}
	if a.ID != "customer-follow-ups" || b.ID != "customer-follow-ups-2" {
		t.Fatalf("ids %q and %q", a.ID, b.ID)
	}
	list, err := s.List()
	if err != nil || len(list) != 2 {
		t.Fatalf("list: %v, %d projects", err, len(list))
	}
	if _, err := s.Create("  ", ""); err == nil {
		t.Fatal("a project with no title was made")
	}
	doc, err := s.App(a.ID)
	if err != nil {
		t.Fatal(err)
	}
	var app map[string]any
	if err := json.Unmarshal(doc, &app); err != nil || app["title"] != "Customer follow-ups!" {
		t.Fatalf("starter app: %v %v", err, app["title"])
	}
}

func TestDirRefusesPathsOutsideTheWorkspace(t *testing.T) {
	s, _ := NewStore(t.TempDir())
	for _, id := range []string{"..", "../x", "a/b", "", "A", "-a", `a\b`, "a..b/.."} {
		if _, err := s.Dir(id); !errors.Is(err, ErrNotFound) {
			t.Errorf("Dir(%q) = %v, want not found", id, err)
		}
	}
}

func TestSaveAppKeepsVersionsAndTheFirstDocument(t *testing.T) {
	s, _ := NewStore(t.TempDir())
	p, _ := s.Create("Desk", "")
	if _, err := s.SaveApp(p.ID, []byte("[1]"), "", "agent"); err == nil {
		t.Fatal("a document that is not an object was kept")
	}
	v, err := s.SaveApp(p.ID, []byte(`{"id":"desk","title":"Desk two","pages":[]}`), "Add a list", "agent")
	if err != nil {
		t.Fatal(err)
	}
	if v.Version != 2 {
		t.Fatalf("first save is version %d, want 2 (1 is the empty app)", v.Version)
	}
	versions, _ := s.Versions(p.ID)
	if len(versions) != 2 || versions[0].Version != 2 || versions[1].Note != "The empty app" {
		t.Fatalf("versions: %+v", versions)
	}
	_, first, err := s.Version(p.ID, 1)
	if err != nil || !strings.Contains(string(first), "This app is empty") {
		t.Fatalf("version 1: %v", err)
	}
	m, _ := s.Get(p.ID)
	if m.AppVersion != 2 || m.Title != "Desk two" {
		t.Fatalf("manifest: %+v", m)
	}
	if _, _, err := s.Version(p.ID, 9); !errors.Is(err, ErrNotFound) {
		t.Fatalf("version 9: %v", err)
	}
}

func TestChangesAreNumberedFiles(t *testing.T) {
	s, _ := NewStore(t.TempDir())
	p, _ := s.Create("Desk", "")
	s.AppendChange(p.ID, "created table contacts", "CREATE TABLE contacts (id INTEGER)")
	s.AppendChange(p.ID, "created\ntable notes", "CREATE TABLE notes (id INTEGER);\nCREATE INDEX n ON notes (id)")
	changes, err := s.Changes(p.ID)
	if err != nil || len(changes) != 2 {
		t.Fatalf("changes: %v %d", err, len(changes))
	}
	if changes[1].Number != 2 || changes[1].Summary != "created table notes" || !strings.Contains(changes[1].SQL, "CREATE INDEX") {
		t.Fatalf("second change: %+v", changes[1])
	}
	dir, _ := s.Dir(p.ID)
	if _, err := os.Stat(filepath.Join(dir, ChangesDir, "0002.sql")); err != nil {
		t.Fatal(err)
	}
}

func TestContext(t *testing.T) {
	s, _ := NewStore(t.TempDir())
	p, _ := s.Create("Desk", "Tickets")
	notes, _ := s.Context(p.ID)
	if !strings.Contains(notes, "Tickets") {
		t.Fatalf("starter notes: %q", notes)
	}
	if err := s.SaveContext(p.ID, "An open ticket has no closed_at."); err != nil {
		t.Fatal(err)
	}
	notes, _ = s.Context(p.ID)
	if notes != "An open ticket has no closed_at.\n" {
		t.Fatalf("notes: %q", notes)
	}
}
