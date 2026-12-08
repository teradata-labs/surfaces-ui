package engine

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

// Column is one column of a table.
type Column struct {
	Name, Type    string
	Nullable, Key bool
	Description   string
}

// Table is one table or view of the database or of an attached catalog.
type Table struct {
	Catalog, Schema, Name string
	// Kind is "table" or "view".
	Kind    string
	Columns []Column
	// Rows is the number of rows, or -1 when unknown.
	Rows int64
	// Description is the table's comment, if it has one.
	Description string
}

// tableFilter narrows a listing. Empty fields match everything; names are compared without regard to case.
type tableFilter struct {
	catalog, schema, table string
	// search is a substring of the table name.
	search        string
	limit, offset int
}

const (
	// Schemas a catalog keeps for itself, in DuckDB and in an attached Postgres or MySQL.
	hiddenSchemas = `schema_name NOT IN ('information_schema', 'pg_catalog', 'pg_toast') AND schema_name NOT LIKE 'pg\_%' ESCAPE '\'`
	hiddenCatalog = `database_name NOT IN ('system', 'temp')`
)

type sqlQuerier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func tableKey(catalog, schema, table string) string {
	return catalog + "\x00" + schema + "\x00" + table
}

// listTables reads tables and views, without their columns, in a fixed order.
func listTables(ctx context.Context, q sqlQuerier, filter tableFilter) ([]Table, error) {
	query := `SELECT database_name, schema_name, name, kind, comment FROM (
		SELECT database_name, schema_name, table_name AS name, 'table' AS kind, comment FROM duckdb_tables() WHERE NOT internal AND NOT temporary
		UNION ALL
		SELECT database_name, schema_name, view_name, 'view', comment FROM duckdb_views() WHERE NOT internal AND NOT temporary
	) AS "all" WHERE ` + hiddenCatalog + ` AND ` + hiddenSchemas
	var args []any
	if filter.catalog != "" {
		query += ` AND lower(database_name) = lower(?)`
		args = append(args, filter.catalog)
	}
	if filter.schema != "" {
		query += ` AND lower(schema_name) = lower(?)`
		args = append(args, filter.schema)
	}
	if filter.table != "" {
		query += ` AND lower(name) = lower(?)`
		args = append(args, filter.table)
	}
	if filter.search != "" {
		query += ` AND lower(name) LIKE lower(?) ESCAPE '\'`
		args = append(args, "%"+escapeLike(filter.search)+"%")
	}
	// The project's own database comes first.
	query += ` ORDER BY database_name <> current_database(), database_name, schema_name, name`
	if filter.limit > 0 {
		query += fmt.Sprintf(` LIMIT %d OFFSET %d`, filter.limit, filter.offset)
	}
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, engineError(ctx, err, 0)
	}
	defer rows.Close()
	var out []Table
	for rows.Next() {
		var t Table
		var comment sql.NullString
		if err := rows.Scan(&t.Catalog, &t.Schema, &t.Name, &t.Kind, &comment); err != nil {
			return nil, engineError(ctx, err, 0)
		}
		// DuckDB's own figure (estimated_size) still counts deleted rows; countRows gives the number.
		t.Rows = -1
		t.Description = comment.String
		out = append(out, t)
	}
	return out, engineError(ctx, rows.Err(), 0)
}

// fillColumns adds each table's columns, with primary keys marked.
func fillColumns(ctx context.Context, q sqlQuerier, tables []Table, filter tableFilter) error {
	if len(tables) == 0 {
		return nil
	}
	where := hiddenCatalog
	var args []any
	if filter.catalog != "" {
		where += ` AND lower(database_name) = lower(?)`
		args = append(args, filter.catalog)
	}
	if filter.schema != "" {
		where += ` AND lower(schema_name) = lower(?)`
		args = append(args, filter.schema)
	}
	if filter.table != "" {
		where += ` AND lower(table_name) = lower(?)`
		args = append(args, filter.table)
	}
	keys := map[string]map[string]bool{}
	keyRows, err := q.QueryContext(ctx, `SELECT database_name, schema_name, table_name, unnest(constraint_column_names) FROM duckdb_constraints() WHERE constraint_type = 'PRIMARY KEY' AND `+where, args...)
	if err != nil {
		return engineError(ctx, err, 0)
	}
	for keyRows.Next() {
		var catalog, schema, table, column string
		if err := keyRows.Scan(&catalog, &schema, &table, &column); err != nil {
			keyRows.Close()
			return engineError(ctx, err, 0)
		}
		key := tableKey(catalog, schema, table)
		if keys[key] == nil {
			keys[key] = map[string]bool{}
		}
		keys[key][column] = true
	}
	keyRows.Close()
	if err := keyRows.Err(); err != nil {
		return engineError(ctx, err, 0)
	}

	index := map[string]int{}
	for i, t := range tables {
		index[tableKey(t.Catalog, t.Schema, t.Name)] = i
	}
	rows, err := q.QueryContext(ctx, `SELECT database_name, schema_name, table_name, column_name, data_type, is_nullable, comment FROM duckdb_columns() WHERE `+where+` ORDER BY database_name, schema_name, table_name, column_index`, args...)
	if err != nil {
		return engineError(ctx, err, 0)
	}
	defer rows.Close()
	for rows.Next() {
		var catalog, schema, table string
		var c Column
		var comment sql.NullString
		if err := rows.Scan(&catalog, &schema, &table, &c.Name, &c.Type, &c.Nullable, &comment); err != nil {
			return engineError(ctx, err, 0)
		}
		key := tableKey(catalog, schema, table)
		at, ok := index[key]
		if !ok {
			continue
		}
		c.Description = comment.String
		c.Key = keys[key][c.Name]
		tables[at].Columns = append(tables[at].Columns, c)
	}
	return engineError(ctx, rows.Err(), 0)
}

// countRows sets Rows for each table (not view) that keep allows, by counting.
func countRows(ctx context.Context, q sqlQuerier, tables []Table, keep func(Table) bool) error {
	for i, t := range tables {
		if t.Kind != "table" || !keep(t) {
			continue
		}
		name := quoteIdent(t.Catalog) + "." + quoteIdent(t.Schema) + "." + quoteIdent(t.Name)
		if err := q.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+name).Scan(&tables[i].Rows); err != nil {
			return engineError(ctx, err, 0)
		}
	}
	return nil
}

// Tables lists tables and views of every attached catalog (no system schemas), with columns filled.
// Rows is counted for tables of the project's own database and is -1 for views and for attached catalogs.
func (d *DB) Tables(ctx context.Context) ([]Table, error) {
	conn, release, err := d.reader(ctx)
	if err != nil {
		return nil, err
	}
	defer release()
	tables, err := listTables(ctx, conn, tableFilter{})
	if err != nil {
		return nil, err
	}
	if err := fillColumns(ctx, conn, tables, tableFilter{}); err != nil {
		return nil, err
	}
	// Rows are counted in the project's own database, where a count is read from the table's own
	// figures; a table of an attached database can be very large and far away, so its count is left unknown.
	var current string
	if err := conn.QueryRowContext(ctx, "SELECT current_database()").Scan(&current); err != nil {
		return nil, engineError(ctx, err, 0)
	}
	if err := countRows(ctx, conn, tables, func(t Table) bool { return t.Catalog == current }); err != nil {
		return nil, err
	}
	if tables == nil {
		tables = []Table{}
	}
	return tables, nil
}

// splitName cuts a name as SQL writes it into its parts: t, schema.t or catalog.schema.t, each part plain or in double quotes.
func splitName(name string) ([]string, bool) {
	tokens := lex(name)
	var parts []string
	for i, t := range tokens {
		if i%2 == 1 {
			if !t.isPunct(".") {
				return nil, false
			}
			continue
		}
		switch t.kind {
		case tokWord:
			parts = append(parts, t.text)
		case tokQuoted:
			parts = append(parts, t.val)
		default:
			return nil, false
		}
	}
	if len(parts) == 0 || len(parts) > 3 || len(tokens)%2 == 0 {
		return nil, false
	}
	return parts, true
}

// findTable resolves a table by the parts of its name. A name with no catalog
// is looked for in the project's own database first, then in attached ones.
func findTable(ctx context.Context, q sqlQuerier, catalog, schema, table string) (*Table, error) {
	missing := func() error {
		name := table
		if schema != "" {
			name = schema + "." + name
		}
		if catalog != "" {
			name = catalog + "." + name
		}
		return newQueryError(CodeUnknownTable, "Table not found: "+name)
	}
	if table == "" {
		return nil, missing()
	}
	filter := tableFilter{catalog: catalog, schema: schema, table: table}
	found, err := listTables(ctx, q, filter)
	if err != nil {
		return nil, err
	}
	if len(found) == 0 {
		return nil, missing()
	}
	pick := found[0]
	if len(found) > 1 {
		// The listing puts the project's own database first; within it, the main schema wins.
		var current string
		if err := q.QueryRowContext(ctx, "SELECT current_database()").Scan(&current); err != nil {
			return nil, engineError(ctx, err, 0)
		}
		var own []Table
		for _, t := range found {
			if t.Catalog == current {
				own = append(own, t)
			}
		}
		switch {
		case len(own) == 1:
			pick = own[0]
		case len(own) > 1:
			chosen := false
			for _, t := range own {
				if t.Schema == "main" {
					pick, chosen = t, true
				}
			}
			if !chosen {
				return nil, newQueryError(CodeUnknownTable, fmt.Sprintf("More than one table is called %s. Say which schema it is in.", table))
			}
		default:
			return nil, newQueryError(CodeUnknownTable, fmt.Sprintf("More than one table is called %s. Say which catalog and schema it is in.", table))
		}
	}
	one := []Table{pick}
	if err := fillColumns(ctx, q, one, tableFilter{catalog: pick.Catalog, schema: pick.Schema, table: pick.Name}); err != nil {
		return nil, err
	}
	return &one[0], nil
}

// Describe returns one table with its columns; name may be "t", "schema.t" or "catalog.schema.t".
// Rows is counted for a table, wherever it is, and is -1 for a view.
func (d *DB) Describe(ctx context.Context, name string) (*Table, error) {
	parts, ok := splitName(strings.TrimSpace(name))
	if !ok {
		return nil, newQueryError(CodeUnknownTable, "Table not found: "+name)
	}
	conn, release, err := d.reader(ctx)
	if err != nil {
		return nil, err
	}
	defer release()
	var catalog, schema string
	table := parts[len(parts)-1]
	if len(parts) == 3 {
		catalog, schema = parts[0], parts[1]
	} else if len(parts) == 2 {
		schema = parts[0]
	}
	found, err := findTable(ctx, conn, catalog, schema, table)
	if err != nil && len(parts) == 2 {
		// catalog.t, for an attached database whose tables are in its main schema.
		if again, againErr := findTable(ctx, conn, parts[0], "", table); againErr == nil {
			found, err = again, nil
		}
	}
	if err != nil {
		return nil, err
	}
	one := []Table{*found}
	if err := countRows(ctx, conn, one, func(Table) bool { return true }); err != nil {
		return nil, err
	}
	return &one[0], nil
}
