package studio

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/project"
)

// fakeDB records what was asked of it.
type fakeDB struct {
	changed []string
	fail    error
	closed  bool
}

func (f *fakeDB) Tables(context.Context) ([]Table, error)          { return nil, nil }
func (f *fakeDB) Describe(context.Context, string) (*Table, error) { return nil, nil }
func (f *fakeDB) Select(context.Context, string, int) ([]string, [][]any, bool, error) {
	return nil, nil, false, nil
}
func (f *fakeDB) Change(_ context.Context, s string) (string, error) {
	if f.fail != nil {
		return "", f.fail
	}
	f.changed = append(f.changed, s)
	return "created table t", nil
}
func (f *fakeDB) Exec(context.Context, []Statement) (int64, error)           { return 0, nil }
func (f *fakeDB) Try(context.Context, []Statement) error                     { return nil }
func (f *fakeDB) Attach(context.Context, string, string, string, bool) error { return nil }
func (f *fakeDB) Detach(context.Context, string) error                       { return nil }
func (f *fakeDB) ImportFile(context.Context, string, string) (int64, error)  { return 0, nil }
func (f *fakeDB) Mounts() []Mount                                            { return nil }
func (f *fakeDB) Close() error                                               { f.closed = true; return nil }

func newRuntime(t *testing.T) (*Runtime, *fakeDB, string) {
	t.Helper()
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	db := &fakeDB{}
	rt := NewRuntime(store, func(string) (Database, error) { return db, nil })
	m, err := store.Create("Desk", "")
	if err != nil {
		t.Fatal(err)
	}
	return rt, db, m.ID
}

// window answers every check on a project with the given problems.
func window(t *testing.T, rt *Runtime, id string, problems ...*studiov1.Problem) (events <-chan *studiov1.WatchResponse, seen chan *studiov1.WatchResponse) {
	t.Helper()
	p, err := rt.Project(id)
	if err != nil {
		t.Fatal(err)
	}
	ch, cancel := p.Hub.Subscribe(true)
	t.Cleanup(cancel)
	seen = make(chan *studiov1.WatchResponse, 16)
	go func() {
		for ev := range ch {
			if c := ev.GetCheckRequested(); c != nil {
				_ = p.Hub.Answer(c.GetCheckId(), problems)
				continue
			}
			seen <- ev
		}
	}()
	return ch, seen
}

func TestWriteAppNeedsAWindow(t *testing.T) {
	rt, _, id := newRuntime(t)
	if _, err := rt.WriteApp(context.Background(), id, `{"id":"a"}`, ""); !errors.Is(err, ErrNoChecker) {
		t.Fatalf("err = %v, want ErrNoChecker", err)
	}
	if m, _ := rt.Store.Get(id); m.AppVersion != 0 {
		t.Fatalf("an unchecked app was kept as version %d", m.AppVersion)
	}
}

func TestWriteAppIsRefusedWithItsProblems(t *testing.T) {
	rt, _, id := newRuntime(t)
	window(t, rt, id, &studiov1.Problem{Path: "/pages/0", Message: "no such route"})
	_, err := rt.WriteApp(context.Background(), id, `{"id":"a"}`, "")
	var refused *Refused
	if !errors.As(err, &refused) || len(refused.Problems) != 1 {
		t.Fatalf("err = %v, want one problem", err)
	}
	if !strings.Contains(err.Error(), "- /pages/0: no such route") {
		t.Fatalf("the refusal does not name the problem: %q", err.Error())
	}
	if m, _ := rt.Store.Get(id); m.AppVersion != 0 {
		t.Fatal("a refused app was kept")
	}
}

func TestWriteAppIsKeptAndAnnounced(t *testing.T) {
	rt, _, id := newRuntime(t)
	_, seen := window(t, rt, id)
	v, err := rt.WriteApp(context.Background(), id, `{"id":"a","title":"Desk"}`, "Add a list")
	if err != nil {
		t.Fatal(err)
	}
	if v.Version != 2 || v.Author != "agent" {
		t.Fatalf("version %+v", v)
	}
	select {
	case ev := <-seen:
		if c := ev.GetAppChanged(); c == nil || c.GetVersion() != 2 || !strings.Contains(c.GetAppJson(), `"title": "Desk"`) {
			t.Fatalf("event %v", ev)
		}
	case <-time.After(time.Second):
		t.Fatal("the window was not told the app changed")
	}
}

func TestCheckTimesOutWhenTheWindowIsSilent(t *testing.T) {
	rt, _, id := newRuntime(t)
	p, _ := rt.Project(id)
	p.Hub.CheckTimeout = 20 * time.Millisecond
	_, cancel := p.Hub.Subscribe(true)
	defer cancel()
	if _, err := rt.WriteApp(context.Background(), id, `{}`, ""); err == nil || !strings.Contains(err.Error(), "did not answer") {
		t.Fatalf("err = %v", err)
	}
}

func TestChangeDatabaseRecordsAndAnnounces(t *testing.T) {
	rt, db, id := newRuntime(t)
	_, seen := window(t, rt, id)
	summary, err := rt.ChangeDatabase(context.Background(), id, "CREATE TABLE t (id INTEGER)")
	if err != nil || summary != "created table t" {
		t.Fatalf("%q %v", summary, err)
	}
	changes, _ := rt.Store.Changes(id)
	if len(changes) != 1 || changes[0].SQL != "CREATE TABLE t (id INTEGER)" {
		t.Fatalf("changes %+v", changes)
	}
	select {
	case ev := <-seen:
		if ev.GetDataChanged().GetSummary() != "created table t" {
			t.Fatalf("event %v", ev)
		}
	case <-time.After(time.Second):
		t.Fatal("no data changed event")
	}
	db.fail = errors.New("syntax error")
	if _, err := rt.ChangeDatabase(context.Background(), id, "CREATE TABL"); err == nil {
		t.Fatal("a failed statement was reported as run")
	}
	if changes, _ := rt.Store.Changes(id); len(changes) != 1 {
		t.Fatal("a failed statement was recorded")
	}
	if _, err := rt.ChangeDatabase(context.Background(), id, "  "); err == nil {
		t.Fatal("an empty statement was accepted")
	}
}

func TestForgetClosesTheDatabase(t *testing.T) {
	rt, db, id := newRuntime(t)
	if _, err := rt.Project(id); err != nil {
		t.Fatal(err)
	}
	rt.Forget(id)
	if !db.closed {
		t.Fatal("the database was left open")
	}
}
