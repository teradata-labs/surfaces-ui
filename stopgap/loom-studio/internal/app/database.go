package app

import (
	"context"

	"github.com/teradata-labs/loom-studio/internal/engine"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// database is a project's DuckDB database, as the runtime uses it.
type database struct{ db *engine.DB }

// OpenDatabase opens a project database on the DuckDB engine.
func OpenDatabase(path string) (studio.Database, error) {
	db, err := engine.Open(path)
	if err != nil {
		return nil, err
	}
	return database{db}, nil
}

func table(t engine.Table) studio.Table {
	out := studio.Table{Catalog: t.Catalog, Schema: t.Schema, Name: t.Name, Kind: t.Kind, Rows: t.Rows}
	for _, c := range t.Columns {
		out.Columns = append(out.Columns, studio.Column{Name: c.Name, Type: c.Type, Nullable: c.Nullable, Key: c.Key, Description: c.Description})
	}
	return out
}

func (d database) Tables(ctx context.Context) ([]studio.Table, error) {
	tables, err := d.db.Tables(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]studio.Table, 0, len(tables))
	for _, t := range tables {
		out = append(out, table(t))
	}
	return out, nil
}

func (d database) Describe(ctx context.Context, name string) (*studio.Table, error) {
	t, err := d.db.Describe(ctx, name)
	if err != nil {
		return nil, err
	}
	out := table(*t)
	return &out, nil
}

func (d database) Select(ctx context.Context, sql string, maxRows int) ([]string, [][]any, bool, error) {
	return d.db.Select(ctx, sql, maxRows)
}

func (d database) Change(ctx context.Context, statements string) (string, error) {
	return d.db.Change(ctx, statements)
}

func (d database) Exec(ctx context.Context, statements []studio.Statement) (int64, error) {
	out := make([]engine.Statement, len(statements))
	for i, s := range statements {
		out[i] = engine.Statement{SQL: s.SQL, Args: s.Args}
	}
	return d.db.Exec(ctx, out)
}

func (d database) Try(ctx context.Context, statements []studio.Statement) error {
	out := make([]engine.Statement, len(statements))
	for i, s := range statements {
		out[i] = engine.Statement{SQL: s.SQL, Args: s.Args}
	}
	return d.db.Try(ctx, out)
}

func (d database) Attach(ctx context.Context, name, kind, target string, readOnly bool) error {
	return d.db.Attach(ctx, name, kind, target, readOnly)
}

func (d database) Detach(ctx context.Context, name string) error { return d.db.Detach(ctx, name) }

func (d database) ImportFile(ctx context.Context, path, table string) (int64, error) {
	return d.db.ImportFile(ctx, path, table)
}

func (d database) Mounts() []studio.Mount {
	handlers := d.db.Handlers()
	out := make([]studio.Mount, len(handlers))
	for i, h := range handlers {
		out[i] = studio.Mount{Path: h.Path, Handler: h.Handler}
	}
	return out
}

func (d database) Close() error { return d.db.Close() }
