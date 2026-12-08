// Package engine is a Studio project's database: one DuckDB file, served to
// the browser as the Surfaces UI source "app" over QueryService, CatalogService
// and SourceService, and changed only through Change, Exec, Attach, Detach and
// ImportFile.
//
// Everything a query path runs is one SELECT or WITH statement, checked from
// DuckDB's own syntax tree and run inside a READ ONLY transaction. A view's
// filters, sorts, grouping and paging are written into SQL around the base
// query; no rows are filtered or sorted in this process.
package engine

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"sync"

	duckdb "github.com/duckdb/duckdb-go/v2"
)

// SourceID is the id of the one Surfaces source a project has.
const SourceID = "app"

// DB is one open project database.
type DB struct {
	sql  *sql.DB
	path string

	mu       sync.Mutex
	onChange []func(summary string)
	attached map[string]attachment // by lower-cased name
	running  map[string]context.CancelFunc
}

// attachment is a catalog attached with Attach, as SourceService describes it.
type attachment struct {
	name, kind string
	// shown is where it points with nothing secret in it: a file's name, or a host and database.
	shown string
}

// Open opens (creating if absent) the DuckDB file at path. path "" means in-memory.
func Open(path string) (*DB, error) {
	connector, err := duckdb.NewConnector(path, func(execer driver.ExecerContext) error {
		// Dates and times mean the same wherever the app runs: truncating to a day or month uses UTC.
		// Errors arrive as JSON, which carries their kind and where in the SQL they are.
		for _, statement := range []string{"SET GLOBAL TimeZone = 'UTC'", "SET GLOBAL errors_as_json = true"} {
			if _, err := execer.ExecContext(context.Background(), statement, nil); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("The database could not be opened: %s", firstLine(err.Error()))
	}
	db := sql.OpenDB(connector)
	if err := db.Ping(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("The database could not be opened: %s", firstLine(err.Error()))
	}
	return &DB{sql: db, path: path, attached: map[string]attachment{}, running: map[string]context.CancelFunc{}}, nil
}

// Close stops running queries and closes the database.
func (d *DB) Close() error {
	d.mu.Lock()
	for _, cancel := range d.running {
		cancel()
	}
	d.mu.Unlock()
	return d.sql.Close()
}

// OnChange registers a callback run after every successful Change, Exec, Attach, Detach or ImportFile, with the summary.
func (d *DB) OnChange(fn func(summary string)) {
	if fn == nil {
		return
	}
	d.mu.Lock()
	d.onChange = append(d.onChange, fn)
	d.mu.Unlock()
}

func (d *DB) changed(summary string) {
	d.mu.Lock()
	callbacks := append([]func(string){}, d.onChange...)
	d.mu.Unlock()
	for _, fn := range callbacks {
		fn(summary)
	}
}

// reader is a connection inside a READ ONLY transaction: nothing run on it can
// change a table of this database or of an attached one. release ends the
// transaction and gives the connection back.
func (d *DB) reader(ctx context.Context) (conn *sql.Conn, release func(), err error) {
	conn, err = d.sql.Conn(ctx)
	if err != nil {
		return nil, nil, engineError(ctx, err, 0)
	}
	if _, err := conn.ExecContext(ctx, "BEGIN TRANSACTION READ ONLY"); err != nil {
		_ = conn.Close()
		return nil, nil, engineError(ctx, err, 0)
	}
	release = func() {
		if _, err := conn.ExecContext(context.Background(), "ROLLBACK"); err != nil {
			// A connection left inside a transaction must not go back to the pool.
			_ = conn.Raw(func(any) error { return driver.ErrBadConn })
		}
		_ = conn.Close()
	}
	return conn, release, nil
}

// CheckReadOnly reports nil when sql is exactly one SELECT/WITH statement that calls none of the refused functions.
func (d *DB) CheckReadOnly(ctx context.Context, sql string) error {
	conn, release, err := d.reader(ctx)
	if err != nil {
		return err
	}
	defer release()
	return inspectSelect(ctx, conn, sql)
}

const defaultSelectRows = 1000

// Select runs one read-only statement (checked with CheckReadOnly) and returns at most maxRows rows as Go values
// safe to JSON-encode (time as ISO 8601 text, decimals as text, bytes as base64, big ints as text).
// maxRows of zero or less means 1,000.
func (d *DB) Select(ctx context.Context, sql string, maxRows int) (columns []string, rows [][]any, truncated bool, err error) {
	if maxRows <= 0 {
		maxRows = defaultSelectRows
	}
	conn, release, err := d.reader(ctx)
	if err != nil {
		return nil, nil, false, err
	}
	defer release()
	if err := inspectSelect(ctx, conn, sql); err != nil {
		return nil, nil, false, err
	}
	result, err := conn.QueryContext(ctx, trimStatement(sql))
	if err != nil {
		return nil, nil, false, engineError(ctx, err, 0)
	}
	defer result.Close()
	columns, kinds, err := columnsOf(result)
	if err != nil {
		return nil, nil, false, err
	}
	rows = [][]any{}
	for result.Next() {
		if len(rows) >= maxRows {
			truncated = true
			break
		}
		values, err := scanRow(result, len(columns))
		if err != nil {
			return nil, nil, false, engineError(ctx, err, 0)
		}
		for i := range values {
			values[i] = jsonSafe(values[i], kinds[i].kind)
		}
		rows = append(rows, values)
	}
	if err := result.Err(); err != nil {
		return nil, nil, false, engineError(ctx, err, 0)
	}
	return columns, rows, truncated, nil
}

// columnsOf reads a result's column names and how each is typed.
func columnsOf(rows *sql.Rows) ([]string, []columnType, error) {
	types, err := rows.ColumnTypes()
	if err != nil {
		return nil, nil, engineError(nil, err, 0)
	}
	names := make([]string, len(types))
	kinds := make([]columnType, len(types))
	for i, t := range types {
		names[i] = t.Name()
		kinds[i] = arrowTypeOf(t.DatabaseTypeName())
	}
	return names, kinds, nil
}

func scanRow(rows *sql.Rows, n int) ([]any, error) {
	values := make([]any, n)
	pointers := make([]any, n)
	for i := range values {
		pointers[i] = &values[i]
	}
	if err := rows.Scan(pointers...); err != nil {
		return nil, err
	}
	return values, nil
}

// ---- changes ----

const changeRefused = "This statement is not a change to tables. Create, alter and drop tables and views, and insert, update and delete rows; attach databases and import files with their own tools."

func plural(n int64, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %s", n, many)
}

// objectName is the name a DDL statement is about, for its summary: the first
// name after the kind of object, with IF [NOT] EXISTS and OR REPLACE skipped.
func objectName(tokens []token) (kind, name string) {
	skip := map[string]bool{"or": true, "replace": true, "temp": true, "temporary": true, "if": true, "not": true, "exists": true, "unique": true, "recursive": true, "persistent": true, "on": true}
	i := 1
	for i < len(tokens) && tokens[i].kind == tokWord && skip[tokens[i].val] {
		i++
	}
	if i >= len(tokens) || tokens[i].kind != tokWord {
		return "", ""
	}
	kind = tokens[i].val
	i++
	for i < len(tokens) && tokens[i].kind == tokWord && skip[tokens[i].val] {
		i++
	}
	var parts []string
	for i < len(tokens) && tokens[i].isName() {
		if tokens[i].kind == tokWord {
			parts = append(parts, tokens[i].text)
		} else {
			parts = append(parts, tokens[i].val)
		}
		if i+2 < len(tokens) && tokens[i+1].isPunct(".") {
			i += 2
			continue
		}
		break
	}
	return kind, strings.Join(parts, ".")
}

var pastTense = map[string]string{"create": "created", "alter": "altered", "drop": "dropped", "truncate": "emptied", "comment": "commented on"}
var rowVerbs = map[string]string{"insert": "inserted", "update": "updated", "delete": "deleted", "merge": "merged"}

// Change runs one or more statements that change the database (DDL and DML) in one transaction, and returns a short
// summary such as "created table contacts; inserted 12 rows" that never contains row values. It refuses ATTACH,
// DETACH, COPY ... TO, INSTALL/LOAD, PRAGMA/SET and anything reading or writing files (those go through Attach and ImportFile).
func (d *DB) Change(ctx context.Context, statements string) (summary string, err error) {
	parts := splitStatements(statements)
	if len(parts) == 0 {
		return "", newQueryError(CodeSyntax, "There is no statement to run.")
	}
	tx, err := d.sql.BeginTx(ctx, nil)
	if err != nil {
		return "", engineError(ctx, err, 0)
	}
	defer func() { _ = tx.Rollback() }()

	type step struct {
		text string
		verb string
		rows int64
	}
	var steps []step
	for _, stmt := range parts {
		verb, err := checkChange(ctx, tx, stmt, changeVerbs, changeRefused)
		if err != nil {
			return "", err
		}
		result, err := tx.ExecContext(ctx, stmt.sql)
		if err != nil {
			return "", engineError(ctx, err, 0)
		}
		affected, _ := result.RowsAffected()
		if past, ok := rowVerbs[verb]; ok {
			// Consecutive statements of one kind are counted together.
			if n := len(steps); n > 0 && steps[n-1].verb == verb {
				steps[n-1].rows += affected
				continue
			}
			steps = append(steps, step{text: past, verb: verb, rows: affected})
			continue
		}
		kind, name := objectName(stmt.tokens)
		text := strings.TrimSpace(pastTense[verb] + " " + kind + " " + name)
		// CREATE TABLE ... AS reports the rows it wrote.
		if verb == "create" && kind == "table" && affected > 0 {
			text += " with " + plural(affected, "row", "rows")
		}
		steps = append(steps, step{text: text, verb: ""})
	}
	if err := tx.Commit(); err != nil {
		return "", engineError(ctx, err, 0)
	}
	out := make([]string, len(steps))
	for i, s := range steps {
		out[i] = s.text
		if s.verb != "" {
			out[i] = s.text + " " + plural(s.rows, "row", "rows")
		}
	}
	summary = strings.Join(out, "; ")
	d.changed(summary)
	return summary, nil
}

// Statement is one statement with its bound arguments.
type Statement struct {
	SQL  string
	Args []any
}

var execVerbs = map[string]bool{"insert": true, "update": true, "delete": true}

const execRefused = "An operation runs INSERT, UPDATE and DELETE statements only, one in each entry."

// Exec runs statements with bound positional arguments ($1, $2, ...) in one transaction and returns the total rows
// affected. Each entry is exactly one INSERT, UPDATE or DELETE; anything else, DDL included, is refused. It fires
// OnChange with a summary that holds no values, e.g. "changed 3 rows". Used by operations.
func (d *DB) Exec(ctx context.Context, statements []Statement) (affected int64, err error) {
	return d.exec(ctx, statements, true)
}

// Try runs statements as Exec would and takes them back: nothing is changed. It is how statements are checked
// before anyone relies on them, with empty values in place of real ones. It reports what is wrong with the
// statements themselves (a table or column that is not there, SQL that cannot be read, a statement Exec refuses).
// What depends on the values, a rule of the table broken or a value that cannot be converted, is not reported.
func (d *DB) Try(ctx context.Context, statements []Statement) error {
	_, err := d.exec(ctx, statements, false)
	var qe *QueryError
	if !errors.As(err, &qe) {
		return err
	}
	switch qe.Code {
	case CodeSyntax, CodeUnknownTable, CodeUnknownColumn, CodeUnsupported, CodeNotReadOnly, CodeMultipleStatements, CodePermission:
		return err
	}
	if strings.HasPrefix(qe.Message, "Binder") {
		return err
	}
	return nil
}

func (d *DB) exec(ctx context.Context, statements []Statement, keep bool) (affected int64, err error) {
	if len(statements) == 0 {
		return 0, nil
	}
	tx, err := d.sql.BeginTx(ctx, nil)
	if err != nil {
		return 0, engineError(ctx, err, 0)
	}
	defer func() { _ = tx.Rollback() }()
	for _, statement := range statements {
		parts := splitStatements(statement.SQL)
		if len(parts) != 1 {
			return 0, newQueryError(CodeUnsupported, execRefused)
		}
		// The first word decides: WITH ... INSERT is not accepted here, so the statement is what it starts as.
		if len(parts[0].tokens) == 0 || parts[0].tokens[0].kind != tokWord || !execVerbs[parts[0].tokens[0].val] {
			return 0, newQueryError(CodeUnsupported, execRefused)
		}
		if _, err := checkChange(ctx, tx, parts[0], execVerbs, execRefused); err != nil {
			return 0, err
		}
		result, err := tx.ExecContext(ctx, parts[0].sql, statement.Args...)
		if err != nil {
			return 0, engineError(ctx, err, 0)
		}
		n, _ := result.RowsAffected()
		affected += n
	}
	if !keep {
		return affected, nil
	}
	if err := tx.Commit(); err != nil {
		return 0, engineError(ctx, err, 0)
	}
	d.changed("changed " + plural(affected, "row", "rows"))
	return affected, nil
}

// ---- attached databases ----

var attachKinds = map[string]string{"duckdb": "", "sqlite": "sqlite", "postgres": "postgres", "mysql": "mysql"}

// shownTarget is where an attachment points, with only what is safe to show.
func shownTarget(kind, target string) string {
	if kind == "duckdb" || kind == "sqlite" {
		return filepath.Base(target)
	}
	var parts []string
	lower := strings.ToLower(target)
	if strings.Contains(lower, "://") {
		// A URI: keep the host and the database, never the user or password.
		rest := target[strings.Index(target, "://")+3:]
		if at := strings.LastIndex(rest, "@"); at >= 0 {
			rest = rest[at+1:]
		}
		if q := strings.IndexAny(rest, "?"); q >= 0 {
			rest = rest[:q]
		}
		return rest
	}
	for _, key := range []string{"host", "port", "dbname", "database"} {
		for _, field := range strings.Fields(target) {
			if k, v, ok := strings.Cut(field, "="); ok && strings.EqualFold(k, key) && v != "" {
				parts = append(parts, v)
			}
		}
	}
	return strings.Join(parts, " / ")
}

// withoutTarget takes a connection string out of an engine message, so a password in it is never shown.
func withoutTarget(message, target string) string {
	if target == "" {
		return message
	}
	return strings.ReplaceAll(message, target, "the database")
}

// Attach attaches another database as a catalog: kind is "duckdb", "sqlite", "postgres" or "mysql"; target is a file
// path or a connection string. Read-only unless readOnly is false. The name must be a plain identifier.
//
// An attachment lasts until Detach or Close: DuckDB does not keep it in the database file, so attach again after Open.
func (d *DB) Attach(ctx context.Context, name, kind, target string, readOnly bool) error {
	if !isPlainIdentifier(name) {
		return newQueryError(CodeUnsupported, "A catalog name uses letters, digits and underscores, and does not start with a digit.")
	}
	extension, ok := attachKinds[kind]
	if !ok {
		return newQueryError(CodeUnsupported, fmt.Sprintf("A database of kind %q cannot be attached. Use duckdb, sqlite, postgres or mysql.", kind))
	}
	if strings.TrimSpace(target) == "" {
		return newQueryError(CodeUnsupported, "Say where the database is: a file path or a connection string.")
	}
	conn, err := d.sql.Conn(ctx)
	if err != nil {
		return engineError(ctx, err, 0)
	}
	defer conn.Close()
	if extension != "" {
		// Loading is enough when the extension is already on this machine; installing fetches it once.
		if _, err := conn.ExecContext(ctx, "LOAD "+extension); err != nil {
			if _, err := conn.ExecContext(ctx, "INSTALL "+extension); err != nil {
				return newQueryError(CodeUnsupported, fmt.Sprintf("DuckDB's %s extension could not be installed: %s", extension, engineMessage(ctx, err)))
			}
			if _, err := conn.ExecContext(ctx, "LOAD "+extension); err != nil {
				return newQueryError(CodeUnsupported, fmt.Sprintf("DuckDB's %s extension could not be loaded: %s", extension, engineMessage(ctx, err)))
			}
		}
	}
	var options []string
	if extension != "" {
		options = append(options, "TYPE "+extension)
	}
	if readOnly {
		options = append(options, "READ_ONLY")
	}
	statement := "ATTACH " + quoteText(target) + " AS " + quoteIdent(name)
	if len(options) > 0 {
		statement += " (" + strings.Join(options, ", ") + ")"
	}
	if _, err := conn.ExecContext(ctx, statement); err != nil {
		failure := engineError(ctx, err, 0)
		var known *QueryError
		if errors.As(failure, &known) {
			return &QueryError{Code: known.Code, Message: withoutTarget(known.Message, target), EngineCode: known.EngineCode, Position: -1}
		}
		return failure
	}
	d.mu.Lock()
	d.attached[strings.ToLower(name)] = attachment{name: name, kind: kind, shown: shownTarget(kind, target)}
	d.mu.Unlock()
	mode := "read-only"
	if !readOnly {
		mode = "writable"
	}
	d.changed(fmt.Sprintf("attached %s database %s (%s)", kind, name, mode))
	return nil
}

func engineMessage(ctx context.Context, err error) string {
	return engineError(ctx, err, 0).Error()
}

// Detach removes an attached catalog.
func (d *DB) Detach(ctx context.Context, name string) error {
	if !isPlainIdentifier(name) {
		return newQueryError(CodeUnsupported, "A catalog name uses letters, digits and underscores, and does not start with a digit.")
	}
	var current string
	if err := d.sql.QueryRowContext(ctx, "SELECT current_database()").Scan(&current); err != nil {
		return engineError(ctx, err, 0)
	}
	if strings.EqualFold(name, current) || strings.EqualFold(name, "temp") || strings.EqualFold(name, "system") {
		return newQueryError(CodeUnsupported, "The project's own database cannot be detached.")
	}
	if _, err := d.sql.ExecContext(ctx, "DETACH "+quoteIdent(name)); err != nil {
		return engineError(ctx, err, 0)
	}
	d.mu.Lock()
	delete(d.attached, strings.ToLower(name))
	d.mu.Unlock()
	d.changed("detached database " + name)
	return nil
}

// importReader is the DuckDB function that reads a file, by its extension.
func importReader(path string) (string, bool) {
	lower := strings.ToLower(path)
	for _, suffix := range []string{".gz", ".zst"} {
		lower = strings.TrimSuffix(lower, suffix)
	}
	switch filepath.Ext(lower) {
	case ".csv", ".tsv", ".txt":
		return "read_csv", true
	case ".parquet", ".pq":
		return "read_parquet", true
	case ".json", ".jsonl", ".ndjson":
		return "read_json", true
	}
	return "", false
}

// ImportFile loads a CSV, Parquet or JSON file into a new table (CREATE TABLE ... AS SELECT * FROM read_xxx(?)) and returns its row count.
func (d *DB) ImportFile(ctx context.Context, path, table string) (rows int64, err error) {
	if !isPlainIdentifier(table) {
		return 0, newQueryError(CodeUnsupported, "A table name uses letters, digits and underscores, and does not start with a digit.")
	}
	reader, ok := importReader(path)
	if !ok {
		return 0, newQueryError(CodeUnsupported, "Only CSV, Parquet and JSON files can be imported (.csv, .tsv, .parquet, .json, .jsonl, .ndjson).")
	}
	tx, err := d.sql.BeginTx(ctx, nil)
	if err != nil {
		return 0, engineError(ctx, err, 0)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, "CREATE TABLE "+quoteIdent(table)+" AS SELECT * FROM "+reader+"(?)", path); err != nil {
		return 0, engineError(ctx, err, 0)
	}
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+quoteIdent(table)).Scan(&rows); err != nil {
		return 0, engineError(ctx, err, 0)
	}
	if err := tx.Commit(); err != nil {
		return 0, engineError(ctx, err, 0)
	}
	d.changed(fmt.Sprintf("imported %s into table %s", plural(rows, "row", "rows"), table))
	return rows, nil
}
