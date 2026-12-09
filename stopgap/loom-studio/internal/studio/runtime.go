// Package studio ties a workspace together: its projects on disk, the open
// database of each, and the hub that tells windows what changed. The API the
// window calls and the tools an agent calls both go through it, so a change
// made by either is recorded and announced the same way.
package studio

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"path/filepath"
	"strings"
	"sync"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/project"
)

// Column is one column of a table.
type Column struct {
	Name        string `json:"name"`
	Type        string `json:"type"`
	Nullable    bool   `json:"nullable"`
	Key         bool   `json:"key,omitempty"`
	Description string `json:"description,omitempty"`
}

// Table is a table or view, with its columns.
type Table struct {
	Catalog string   `json:"catalog,omitempty"`
	Schema  string   `json:"schema,omitempty"`
	Name    string   `json:"name"`
	Kind    string   `json:"kind"`
	Columns []Column `json:"columns,omitempty"`
	// Rows is -1 when unknown.
	Rows int64 `json:"rows"`
}

// Statement is one statement that changes rows, with its bound arguments.
type Statement struct {
	SQL  string
	Args []any
}

// Mount is one HTTP handler and the path it is served at.
type Mount struct {
	Path    string
	Handler http.Handler
}

// Database is a project's database. internal/engine implements it on DuckDB.
type Database interface {
	Tables(ctx context.Context) ([]Table, error)
	Describe(ctx context.Context, name string) (*Table, error)
	// Select runs one read-only statement and returns at most maxRows rows.
	Select(ctx context.Context, sql string, maxRows int) (columns []string, rows [][]any, truncated bool, err error)
	// Change runs statements that change the database and says what they did, without row values.
	Change(ctx context.Context, statements string) (summary string, err error)
	// Exec runs INSERT, UPDATE and DELETE statements with bound arguments in one transaction.
	Exec(ctx context.Context, statements []Statement) (affected int64, err error)
	// Try runs statements as Exec would and takes them back. It reports what is wrong with the statements
	// themselves, not what depends on the values they were given.
	Try(ctx context.Context, statements []Statement) error
	Attach(ctx context.Context, name, kind, target string, readOnly bool) error
	Detach(ctx context.Context, name string) error
	ImportFile(ctx context.Context, path, table string) (rows int64, err error)
	// Mounts are the Surfaces UI services over this database.
	Mounts() []Mount
	Close() error
}

// OpenDatabase opens the database file at path, making it when it is missing.
type OpenDatabase func(path string) (Database, error)

// Open is a project in use: its database and its hub.
type Open struct {
	ID  string
	DB  Database
	Hub *Hub
	// problems says, by connection name, why a kept connection is not attached. Guarded by the runtime's lock.
	problems map[string]string
}

// Runtime is a workspace in use.
type Runtime struct {
	Store *project.Store
	open  OpenDatabase
	// Getenv reads a secret by name; os.Getenv when nil.
	Getenv func(string) string
	// HTTP is how APIs are reached; the default transport when nil.
	HTTP http.RoundTripper
	mu   sync.Mutex
	live map[string]*Open
	// mcp are the sessions open with MCP servers, by project and connection.
	mcp map[string]*mcpSession
}

// NewRuntime makes a runtime over a store. open is how a project's database is opened.
func NewRuntime(store *project.Store, open OpenDatabase) *Runtime {
	return &Runtime{Store: store, open: open, live: map[string]*Open{}}
}

// Project returns a project in use, opening its database the first time.
func (r *Runtime) Project(id string) (*Open, error) {
	dir, err := r.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if p, ok := r.live[id]; ok {
		return p, nil
	}
	db, err := r.open(filepath.Join(dir, filepath.FromSlash(project.DatabaseFile)))
	if err != nil {
		return nil, fmt.Errorf("the database of %q could not be opened: %w", id, err)
	}
	p := &Open{ID: id, DB: db, Hub: NewHub()}
	r.reconnect(context.Background(), id, dir, p)
	r.live[id] = p
	return p, nil
}

// Forget closes a project's database, before its folder is removed.
func (r *Runtime) Forget(id string) {
	r.mu.Lock()
	p := r.live[id]
	delete(r.live, id)
	r.mu.Unlock()
	if p != nil {
		_ = p.DB.Close()
	}
}

// Close closes every open database.
func (r *Runtime) Close() {
	r.mcpCloseAll()
	r.mu.Lock()
	defer r.mu.Unlock()
	for id, p := range r.live {
		_ = p.DB.Close()
		delete(r.live, id)
	}
}

// Refused is returned by WriteApp when the document has problems. Nothing was kept.
type Refused struct {
	Problems []*studiov1.Problem
}

func (e *Refused) Error() string {
	const most = 40
	var b strings.Builder
	b.WriteString("The app was not kept. Fix these and send it again:")
	for i, p := range e.Problems {
		if i == most {
			fmt.Fprintf(&b, "\n…and %d more.", len(e.Problems)-most)
			break
		}
		fmt.Fprintf(&b, "\n- %s: %s", p.GetPath(), p.GetMessage())
	}
	return b.String()
}

// WriteApp is how an agent's document becomes the app: a window checks it,
// and only a document with no problems is kept as a new version and announced.
func (r *Runtime) WriteApp(ctx context.Context, id, appJSON, note string) (*project.Version, error) {
	p, err := r.Project(id)
	if err != nil {
		return nil, err
	}
	problems, err := p.Hub.Check(ctx, appJSON)
	if err != nil {
		return nil, err
	}
	if len(problems) > 0 {
		return nil, &Refused{Problems: problems}
	}
	return r.keep(p, appJSON, note, "agent")
}

// SaveApp keeps a document a person saved or restored. The window checked it before it called.
func (r *Runtime) SaveApp(id, appJSON, note string) (*project.Version, error) {
	p, err := r.Project(id)
	if err != nil {
		return nil, err
	}
	return r.keep(p, appJSON, note, "person")
}

func (r *Runtime) keep(p *Open, appJSON, note, author string) (*project.Version, error) {
	v, err := r.Store.SaveApp(p.ID, []byte(appJSON), note, author)
	if err != nil {
		return nil, err
	}
	doc, err := r.Store.App(p.ID)
	if err != nil {
		return nil, err
	}
	p.Hub.Publish(&studiov1.WatchResponse{Event: &studiov1.WatchResponse_AppChanged{AppChanged: &studiov1.AppChanged{Version: v.Version, AppJson: string(doc), Note: v.Note}}})
	return v, nil
}

// ChangeDatabase runs statements that change a project's database, records
// them so the database can be built again, and tells windows to read again.
func (r *Runtime) ChangeDatabase(ctx context.Context, id, statements string) (string, error) {
	p, err := r.Project(id)
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(statements) == "" {
		return "", errors.New("there is no statement to run")
	}
	summary, err := p.DB.Change(ctx, statements)
	if err != nil {
		return "", err
	}
	if _, err := r.Store.AppendChange(id, summary, statements); err != nil {
		return "", fmt.Errorf("the database changed (%s) but the change could not be recorded: %w", summary, err)
	}
	r.Audit(ctx, id, "database.changed", "", summary, "")
	r.DataChanged(p, summary)
	return summary, nil
}

// DataChanged tells windows that a project's data changed.
func (r *Runtime) DataChanged(p *Open, summary string) {
	p.Hub.Publish(&studiov1.WatchResponse{Event: &studiov1.WatchResponse_DataChanged{DataChanged: &studiov1.DataChanged{Summary: summary}}})
}

// SaveContext replaces a project's notes for agents and tells windows.
func (r *Runtime) SaveContext(id, notes string) error {
	if err := r.Store.SaveContext(id, notes); err != nil {
		return err
	}
	if p, err := r.Project(id); err == nil {
		p.Hub.Publish(&studiov1.WatchResponse{Event: &studiov1.WatchResponse_ContextChanged{ContextChanged: &studiov1.ContextChanged{}}})
	}
	return nil
}

type actorKey struct{}

// WithActor says who is doing the work a context carries: a person's name, "agent" or "Studio".
func WithActor(ctx context.Context, actor string) context.Context {
	return context.WithValue(ctx, actorKey{}, actor)
}

type personKey struct{}

// WithPerson says who signed in to make the call a context carries.
func WithPerson(ctx context.Context, name string) context.Context {
	return context.WithValue(ctx, personKey{}, name)
}

// Person is who signed in, or empty when the process asks nobody to.
func Person(ctx context.Context) string {
	name, _ := ctx.Value(personKey{}).(string)
	return name
}

// Actor is who is doing the work; "Studio" when nobody was named.
func Actor(ctx context.Context) string {
	if a, ok := ctx.Value(actorKey{}).(string); ok && a != "" {
		return a
	}
	return "Studio"
}

// Audit adds a line to a project's audit trail. A line that cannot be
// written is logged, not returned: the work it describes has been done.
func (r *Runtime) Audit(ctx context.Context, id, action, subject, summary, digest string) {
	if err := r.Store.AppendAudit(id, project.AuditEntry{Actor: Actor(ctx), Action: action, Subject: subject, Summary: summary, Digest: digest}); err != nil {
		log.Printf("audit: %s %s in %s was not recorded: %v", action, subject, id, err)
	}
}
