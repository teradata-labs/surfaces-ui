package engine

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func openTest(t *testing.T) *DB {
	t.Helper()
	db, err := Open(filepath.Join(t.TempDir(), "app.duckdb"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func mustChange(t *testing.T, db *DB, statements string) string {
	t.Helper()
	summary, err := db.Change(context.Background(), statements)
	if err != nil {
		t.Fatalf("Change(%q): %v", statements, err)
	}
	return summary
}

func seed(t *testing.T, db *DB) {
	t.Helper()
	mustChange(t, db, `CREATE TABLE items (id INTEGER PRIMARY KEY, name VARCHAR NOT NULL, price DECIMAL(10,2), added DATE);
		INSERT INTO items VALUES (1, 'apple', 1.50, DATE '2024-01-05'), (2, 'pear; DROP TABLE items', 2.25, DATE '2024-02-11'), (3, 'fig', NULL, NULL);
		CREATE VIEW cheap AS SELECT * FROM items WHERE price < 2`)
}

func codeOf(err error) string {
	var failure *QueryError
	if errors.As(err, &failure) {
		return failure.Code
	}
	if err == nil {
		return ""
	}
	return "(not a QueryError: " + err.Error() + ")"
}

func count(t *testing.T, db *DB, table string) int64 {
	t.Helper()
	_, rows, _, err := db.Select(context.Background(), "SELECT COUNT(*) FROM "+table, 1)
	if err != nil {
		t.Fatalf("count %s: %v", table, err)
	}
	return rows[0][0].(int64)
}

func TestCheckReadOnly(t *testing.T) {
	db := openTest(t)
	seed(t, db)
	mustChange(t, db, `CREATE TABLE "notes.csv" (id INTEGER); CREATE SEQUENCE ids`)
	tests := []struct {
		name, sql, code string
	}{
		{"a select", "SELECT * FROM items", ""},
		{"a select with a trailing semicolon and comment", "SELECT * FROM items; -- all of them", ""},
		{"a with", "WITH x AS (SELECT 1 AS a) SELECT * FROM x", ""},
		{"a union", "SELECT 1 UNION ALL SELECT 2", ""},
		{"words of a write inside a string", "SELECT 'DELETE FROM items; DROP TABLE items' AS note", ""},
		{"a table that really is called like a file", `SELECT * FROM "notes.csv"`, ""},
		{"a harmless table function", "SELECT * FROM range(3)", ""},
		{"nothing", "  ;  ", CodeSyntax},
		{"a syntax error", "SELEC * FORM items WHERE", CodeSyntax},
		{"an insert", "INSERT INTO items VALUES (9, 'x', 1, NULL)", CodeNotReadOnly},
		{"an insert that returns rows", "INSERT INTO items VALUES (9, 'x', 1, NULL) RETURNING id", CodeNotReadOnly},
		{"a data-modifying common table expression", "WITH gone AS (DELETE FROM items RETURNING id) SELECT * FROM gone", CodeNotReadOnly},
		{"a delete", "DELETE FROM items WHERE 1 = 0", CodeNotReadOnly},
		{"a drop", "DROP TABLE items", CodeNotReadOnly},
		{"a create", "CREATE TABLE x AS SELECT 1", CodeNotReadOnly},
		{"a copy to a file", "COPY items TO '/tmp/items.csv'", CodeNotReadOnly},
		{"an attach", "ATTACH '/tmp/other.duckdb' AS other", CodeNotReadOnly},
		{"a pragma", "PRAGMA database_list", CodeNotReadOnly},
		{"a set", "SET enable_external_access = true", CodeNotReadOnly},
		{"a call", "CALL pragma_version()", CodeNotReadOnly},
		{"two selects", "SELECT 1; SELECT 2", CodeMultipleStatements},
		{"a select then a write", "SELECT 1; DELETE FROM items", CodeMultipleStatements},
		{"postgres_query", "SELECT * FROM postgres_query('pg', 'DELETE FROM orders')", CodeUnsupported},
		{"postgres_execute", "SELECT postgres_execute('pg', 'DROP TABLE orders')", CodeUnsupported},
		{"mysql_query", "SELECT * FROM mysql_query('my', 'SELECT 1')", CodeUnsupported},
		{"mysql_execute in a subquery", "SELECT (SELECT mysql_execute('my', 'DROP TABLE t'))", CodeUnsupported},
		{"sqlite_query", "SELECT * FROM sqlite_query('lite', 'SELECT 1')", CodeUnsupported},
		{"sqlite_scan", "SELECT * FROM sqlite_scan('/tmp/x.db', 't')", CodeUnsupported},
		{"postgres_scan with a quoted name", `SELECT * FROM "postgres_scan"('dbname=x', 'public', 't')`, CodeUnsupported},
		{"secrets", "SELECT * FROM duckdb_secrets()", CodeUnsupported},
		{"read_csv", "SELECT * FROM read_csv('/etc/passwd')", CodePermission},
		{"read_parquet in a join", "SELECT * FROM items JOIN read_parquet('x.parquet') ON true", CodePermission},
		{"read_text in a common table expression", "WITH f AS (SELECT * FROM read_text('/etc/hosts')) SELECT * FROM f", CodePermission},
		{"read_json_auto", "SELECT * FROM read_json_auto('x.json')", CodePermission},
		{"glob", "SELECT * FROM glob('/home/*')", CodePermission},
		{"parquet_scan", "SELECT * FROM parquet_scan('x.parquet')", CodePermission},
		{"the environment", "SELECT getenv('HOME')", CodePermission},
		{"SQL in a string", "SELECT * FROM query('SELECT * FROM read_csv(''/etc/passwd'')')", CodePermission},
		{"a file named as a table", "SELECT * FROM '/etc/passwd.csv'", CodePermission},
		{"a file named as a quoted table", `SELECT * FROM "data.parquet"`, CodePermission},
		{"a file named as an unquoted table", "SELECT * FROM data.csv", CodePermission},
		{"a file hidden behind a common table expression of its name", `SELECT * FROM (WITH "x.csv" AS (SELECT 1) SELECT 1) AS a, "x.csv"`, CodePermission},
		{"a remote file", "SELECT * FROM 'https://example.com/x.parquet'", CodePermission},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := db.CheckReadOnly(context.Background(), tt.sql)
			if got := codeOf(err); got != tt.code {
				t.Errorf("CheckReadOnly(%q) = %s (%v), want %q", tt.sql, got, err, tt.code)
			}
		})
	}
	if n := count(t, db, "items"); n != 3 {
		t.Errorf("items holds %d rows after the checks, want 3", n)
	}
}

// Queries run inside a READ ONLY transaction, so even a statement that got
// past the check could not write. This runs writes on the reader directly.
func TestReaderCannotWrite(t *testing.T) {
	db := openTest(t)
	seed(t, db)
	mustChange(t, db, "CREATE SEQUENCE ids")
	ctx := context.Background()
	for _, statement := range []string{
		"INSERT INTO items VALUES (9, 'x', 1, NULL) RETURNING id",
		"WITH gone AS (DELETE FROM items RETURNING id) SELECT * FROM gone",
		"UPDATE items SET name = 'x'",
		"DELETE FROM items",
		"DROP TABLE items",
		"CREATE TABLE made (id INTEGER)",
		"SELECT nextval('ids')",
	} {
		conn, release, err := db.reader(ctx)
		if err != nil {
			t.Fatal(err)
		}
		rows, err := conn.QueryContext(ctx, statement)
		if err == nil {
			for rows.Next() {
			}
			err = rows.Err()
			_ = rows.Close()
		}
		release()
		if err == nil || !strings.Contains(err.Error(), "read-only") {
			t.Errorf("%q on the reader: got %v, want a read-only refusal", statement, err)
		}
	}
	if n := count(t, db, "items"); n != 3 {
		t.Errorf("items holds %d rows, want 3", n)
	}
	// The connection goes back to the pool out of its transaction: a change still works.
	mustChange(t, db, "INSERT INTO items VALUES (4, 'kiwi', 1, NULL)")
}

func TestSelect(t *testing.T) {
	db := openTest(t)
	seed(t, db)
	ctx := context.Background()
	columns, rows, truncated, err := db.Select(ctx, "SELECT id, name, price, added FROM items ORDER BY id", 2)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(columns, ",") != "id,name,price,added" || len(rows) != 2 || !truncated {
		t.Fatalf("columns %v, %d rows, truncated %v", columns, len(rows), truncated)
	}
	encoded, err := json.Marshal(rows)
	if err != nil {
		t.Fatal(err)
	}
	if want := `[[1,"apple","1.50","2024-01-05"],[2,"pear; DROP TABLE items","2.25","2024-02-11"]]`; string(encoded) != want {
		t.Errorf("rows as JSON\n got: %s\nwant: %s", encoded, want)
	}
	_, rows, truncated, err = db.Select(ctx, `SELECT TIMESTAMP '2024-01-05 10:11:12.5' AS at, TIMESTAMPTZ '2024-01-05 10:11:12+02' AS tz, 9007199254740993 AS big,
		170141183460469231731687303715884105727 AS huge, 'ab'::BLOB AS bytes, [1, 2] AS list, {'a': 1, 'b': 'x'} AS pair, NULL AS nothing, TIME '10:11:12' AS clock, 1.5::DOUBLE AS d, true AS yes`, 10)
	if err != nil {
		t.Fatal(err)
	}
	encoded, _ = json.Marshal(rows[0])
	if want := `["2024-01-05T10:11:12.5Z","2024-01-05T08:11:12Z","9007199254740993","170141183460469231731687303715884105727","YWI=",[1,2],{"a":1,"b":"x"},null,"10:11:12",1.5,true]`; string(encoded) != want || truncated {
		t.Errorf("values as JSON\n got: %s\nwant: %s", encoded, want)
	}
	if _, _, _, err := db.Select(ctx, "DELETE FROM items", 10); codeOf(err) != CodeNotReadOnly {
		t.Errorf("Select of a delete: %v", err)
	}
	if _, _, _, err := db.Select(ctx, "SELECT * FROM nowhere", 10); codeOf(err) != CodeUnknownTable {
		t.Errorf("Select of a missing table: %v", err)
	}
}

func TestDatesAreUTC(t *testing.T) {
	db := openTest(t)
	_, rows, _, err := db.Select(context.Background(), `SELECT current_setting('TimeZone'), CAST(DATE_TRUNC('day', TIMESTAMPTZ '2024-03-10 23:30:00-08') AS VARCHAR)`, 1)
	if err != nil {
		t.Fatal(err)
	}
	if rows[0][0] != "UTC" || rows[0][1] != "2024-03-11 00:00:00+00" {
		t.Errorf("got %v, want UTC and the UTC day", rows[0])
	}
}

func TestChange(t *testing.T) {
	db := openTest(t)
	var mu sync.Mutex
	var heard []string
	db.OnChange(func(summary string) {
		mu.Lock()
		heard = append(heard, summary)
		mu.Unlock()
	})
	summary := mustChange(t, db, `CREATE TABLE contacts (id INTEGER PRIMARY KEY, name VARCHAR);
		INSERT INTO contacts VALUES (1, 'Ana; secret'), (2, 'Ben');
		INSERT INTO contacts VALUES (3, 'Cy');
		UPDATE contacts SET name = 'Benjamin' WHERE id = 2;
		DELETE FROM contacts WHERE id = 3;
		CREATE VIEW named AS SELECT * FROM contacts WHERE name IS NOT NULL;
		ALTER TABLE contacts ADD COLUMN email VARCHAR;
		CREATE TABLE copy_of AS SELECT * FROM contacts;
		DROP TABLE copy_of`)
	want := "created table contacts; inserted 3 rows; updated 1 row; deleted 1 row; created view named; altered table contacts; created table copy_of with 2 rows; dropped table copy_of"
	if summary != want {
		t.Errorf("summary\n got: %s\nwant: %s", summary, want)
	}
	if strings.Contains(summary, "Ana") || strings.Contains(summary, "secret") {
		t.Errorf("the summary holds a row value: %s", summary)
	}
	if len(heard) != 1 || heard[0] != summary {
		t.Errorf("OnChange heard %v", heard)
	}

	// One transaction: a failure part way leaves nothing behind, and nothing is announced.
	if _, err := db.Change(context.Background(), "INSERT INTO contacts VALUES (7, 'Di', NULL); INSERT INTO nowhere VALUES (1)"); err == nil {
		t.Fatal("a change with a failing statement succeeded")
	}
	if n := count(t, db, "contacts"); n != 2 {
		t.Errorf("contacts holds %d rows after a failed change, want 2", n)
	}
	if len(heard) != 1 {
		t.Errorf("OnChange ran for a failed change: %v", heard)
	}
}

func TestChangeRefusals(t *testing.T) {
	db := openTest(t)
	seed(t, db)
	dir := t.TempDir()
	csv := filepath.Join(dir, "people.csv")
	if err := os.WriteFile(csv, []byte("id,name\n1,Ana\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "out.csv")
	tests := []struct{ name, sql, code string }{
		{"attach", "ATTACH '" + filepath.Join(dir, "other.duckdb") + "' AS other", CodeUnsupported},
		{"detach", "DETACH other", CodeUnsupported},
		{"copy to a file", "COPY items TO '" + out + "'", CodeUnsupported},
		{"copy from a file", "COPY items FROM '" + csv + "'", CodeUnsupported},
		{"export", "EXPORT DATABASE '" + dir + "'", CodeUnsupported},
		{"install", "INSTALL httpfs", CodeUnsupported},
		{"load", "LOAD httpfs", CodeUnsupported},
		{"pragma", "PRAGMA enable_profiling", CodeUnsupported},
		{"set", "SET enable_external_access = true", CodeUnsupported},
		{"reset", "RESET memory_limit", CodeUnsupported},
		{"use", "USE memory", CodeUnsupported},
		{"call", "CALL pragma_version()", CodeUnsupported},
		{"a select", "SELECT * FROM items", CodeUnsupported},
		{"a transaction of its own", "BEGIN; DELETE FROM items; COMMIT", CodeUnsupported},
		{"a secret", "CREATE SECRET s (TYPE s3, KEY_ID 'k', SECRET 'v')", CodeUnsupported},
		{"a persistent secret", "CREATE PERSISTENT SECRET s (TYPE s3, KEY_ID 'k', SECRET 'v')", CodeUnsupported},
		{"a table read from a file", "CREATE TABLE people AS SELECT * FROM read_csv('" + csv + "')", CodePermission},
		{"a table read from a file named as a table", "CREATE TABLE people AS SELECT * FROM '" + csv + "'", CodePermission},
		{"a table read from a file by the short form", `CREATE TABLE people AS TABLE "` + csv + `"`, CodePermission},
		{"an insert read from a file", "INSERT INTO items SELECT 9, name, 1, NULL FROM read_csv_auto('" + csv + "')", CodePermission},
		{"an insert read from a file in a from list", "INSERT INTO items SELECT 9, 'x', 1, NULL FROM items, '" + csv + "'", CodePermission},
		{"a view over a file", "CREATE VIEW people AS SELECT * FROM read_csv('" + csv + "')", CodePermission},
		{"a view over a file named unquoted", "CREATE VIEW people AS SELECT * FROM people.csv", CodePermission},
		{"a macro over a file", "CREATE MACRO people() AS TABLE SELECT * FROM read_csv('" + csv + "')", CodePermission},
		{"a view over the environment", "CREATE VIEW home AS SELECT getenv('HOME') AS home", CodePermission},
		{"a pass-through to an attached database", "INSERT INTO items SELECT * FROM postgres_query('pg', 'SELECT 1')", CodeUnsupported},
		{"an update from a file", "UPDATE items SET name = f.name FROM '" + csv + "' AS f WHERE f.id = items.id", CodePermission},
		{"a refused statement after an allowed one", "INSERT INTO items VALUES (8, 'x', 1, NULL); COPY items TO '" + out + "'", CodeUnsupported},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := db.Change(context.Background(), tt.sql)
			if got := codeOf(err); got != tt.code {
				t.Errorf("Change(%q) = %s (%v), want %s", tt.sql, got, err, tt.code)
			}
		})
	}
	if _, err := os.Stat(out); err == nil {
		t.Errorf("a refused COPY wrote %s", out)
	}
	if n := count(t, db, "items"); n != 3 {
		t.Errorf("items holds %d rows after refused changes, want 3", n)
	}
	// What looks like a file but is text, or a name used as a column, is not refused.
	mustChange(t, db, `INSERT INTO items VALUES (5, 'report.csv', 1, NULL), (6, '/tmp/x.parquet', 2, NULL);
		UPDATE items SET name = 'from here, ''a.csv''' WHERE id = 5;
		CREATE TABLE logs (copy INTEGER, export VARCHAR, load VARCHAR);
		CREATE VIEW months AS SELECT EXTRACT(month FROM added) AS month, TRIM(BOTH 'x' FROM name) AS name FROM items`)
}

func TestExec(t *testing.T) {
	db := openTest(t)
	seed(t, db)
	var heard []string
	db.OnChange(func(summary string) { heard = append(heard, summary) })
	ctx := context.Background()
	affected, err := db.Exec(ctx, []Statement{
		{SQL: "INSERT INTO items (id, name, price) VALUES ($1, $2, $3)", Args: []any{10, "plum'); DROP TABLE items;--", 3.5}},
		{SQL: "UPDATE items SET price = $1 WHERE id IN ($2, $3)", Args: []any{9.99, 1, 2}},
		{SQL: "DELETE FROM items WHERE id = $1;", Args: []any{3}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if affected != 4 {
		t.Errorf("affected %d, want 4", affected)
	}
	if len(heard) != 1 || heard[0] != "changed 4 rows" {
		t.Errorf("OnChange heard %v", heard)
	}
	_, rows, _, err := db.Select(ctx, "SELECT name FROM items WHERE id = 10", 1)
	if err != nil || len(rows) != 1 || rows[0][0] != "plum'); DROP TABLE items;--" {
		t.Errorf("the bound text came back as %v (%v)", rows, err)
	}

	refused := []struct {
		name string
		stmt Statement
	}{
		{"a create", Statement{SQL: "CREATE TABLE x (id INTEGER)"}},
		{"a drop", Statement{SQL: "DROP TABLE items"}},
		{"an alter", Statement{SQL: "ALTER TABLE items ADD COLUMN x INTEGER"}},
		{"a select", Statement{SQL: "SELECT 1"}},
		{"a truncate", Statement{SQL: "TRUNCATE items"}},
		{"two statements in one entry", Statement{SQL: "DELETE FROM items WHERE id = 1; DELETE FROM items WHERE id = 2"}},
		{"an empty entry", Statement{SQL: "  "}},
		{"a with in front", Statement{SQL: "WITH x AS (SELECT 1) DELETE FROM items"}},
		{"an attach", Statement{SQL: "ATTACH 'x.duckdb' AS x"}},
		{"an insert from a file", Statement{SQL: "INSERT INTO items SELECT * FROM read_csv('x.csv')"}},
	}
	for _, tt := range refused {
		t.Run(tt.name, func(t *testing.T) {
			before := count(t, db, "items")
			// The refused entry comes after one that would change a row: nothing may be kept.
			_, err := db.Exec(ctx, []Statement{{SQL: "DELETE FROM items WHERE id = $1", Args: []any{1}}, tt.stmt})
			if code := codeOf(err); code != CodeUnsupported && code != CodePermission {
				t.Errorf("Exec(%q) = %v, want a refusal", tt.stmt.SQL, err)
			}
			if after := count(t, db, "items"); after != before {
				t.Errorf("a refused Exec changed items from %d to %d rows", before, after)
			}
		})
	}
	if len(heard) != 1 {
		t.Errorf("OnChange ran for a refused Exec: %v", heard)
	}
}

func TestAttachAndDetach(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	otherPath := filepath.Join(dir, "warehouse.duckdb")
	other, err := Open(otherPath)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := other.Change(ctx, "CREATE TABLE orders (id INTEGER PRIMARY KEY, total DOUBLE); INSERT INTO orders VALUES (1, 10), (2, 20.5)"); err != nil {
		t.Fatal(err)
	}
	if err := other.Close(); err != nil {
		t.Fatal(err)
	}

	db := openTest(t)
	seed(t, db)
	var heard []string
	db.OnChange(func(summary string) { heard = append(heard, summary) })

	for _, bad := range []struct{ name, kind, target string }{{"bad name", "duckdb", otherPath}, {"x; DROP TABLE items", "duckdb", otherPath}, {"wh", "oracle", otherPath}, {"wh", "duckdb", " "}} {
		if err := db.Attach(ctx, bad.name, bad.kind, bad.target, true); codeOf(err) != CodeUnsupported {
			t.Errorf("Attach(%q, %q, %q) = %v, want a refusal", bad.name, bad.kind, bad.target, err)
		}
	}
	if err := db.Attach(ctx, "wh", "duckdb", otherPath, true); err != nil {
		t.Fatalf("Attach: %v", err)
	}
	if len(heard) != 1 || heard[0] != "attached duckdb database wh (read-only)" || strings.Contains(heard[0], dir) {
		t.Errorf("OnChange heard %v", heard)
	}

	_, rows, _, err := db.Select(ctx, "SELECT SUM(total) FROM wh.main.orders", 1)
	if err != nil || rows[0][0] != 30.5 {
		t.Errorf("a query over the attached catalog gave %v (%v)", rows, err)
	}
	tables, err := db.Tables(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, table := range tables {
		names = append(names, table.Catalog+"."+table.Schema+"."+table.Name+":"+table.Kind)
	}
	if got, want := strings.Join(names, " "), "app.main.cheap:view app.main.items:table wh.main.orders:table"; got != want {
		t.Errorf("Tables\n got: %s\nwant: %s", got, want)
	}
	described, err := db.Describe(ctx, "wh.main.orders")
	if err != nil {
		t.Fatal(err)
	}
	if described.Catalog != "wh" || len(described.Columns) != 2 || !described.Columns[0].Key || described.Columns[1].Type != "DOUBLE" {
		t.Errorf("Describe(wh.main.orders) = %+v", described)
	}
	if byCatalog, err := db.Describe(ctx, "wh.orders"); err != nil || byCatalog.Catalog != "wh" {
		t.Errorf("Describe(wh.orders) = %+v, %v", byCatalog, err)
	}
	if alone, err := db.Describe(ctx, "orders"); err != nil || alone.Catalog != "wh" {
		t.Errorf("Describe(orders) = %+v, %v", alone, err)
	}

	// Attached read-only: a change to it is refused by the engine.
	if _, err := db.Change(ctx, "INSERT INTO wh.main.orders VALUES (3, 1)"); err == nil {
		t.Error("an insert into a read-only attachment succeeded")
	}
	if source := db.describeSource(); len(source.GetConnections()) != 1 || source.GetConnections()[0].GetName() != "wh" || source.GetConnections()[0].GetScope() != "warehouse.duckdb" {
		t.Errorf("the source's connections are %v", source.GetConnections())
	}

	if err := db.Detach(ctx, "app"); codeOf(err) != CodeUnsupported {
		t.Errorf("detaching the project's own database: %v", err)
	}
	if err := db.Detach(ctx, "wh"); err != nil {
		t.Fatalf("Detach: %v", err)
	}
	if heard[len(heard)-1] != "detached database wh" {
		t.Errorf("OnChange heard %v", heard)
	}
	if _, _, _, err := db.Select(ctx, "SELECT * FROM wh.main.orders", 1); err == nil {
		t.Error("the detached catalog still answers")
	}
	if err := db.Detach(ctx, "wh"); err == nil {
		t.Error("detaching twice succeeded")
	}

	// Writable when asked for.
	if err := db.Attach(ctx, "wh", "duckdb", otherPath, false); err != nil {
		t.Fatalf("Attach writable: %v", err)
	}
	if _, err := db.Change(ctx, "INSERT INTO wh.main.orders VALUES (3, 1)"); err != nil {
		t.Errorf("an insert into a writable attachment: %v", err)
	}
}

// SQLite needs DuckDB's sqlite extension, which is fetched once from the network.
func TestAttachSQLite(t *testing.T) {
	ctx := context.Background()
	db := openTest(t)
	path := filepath.Join(t.TempDir(), "notes.sqlite")
	if err := db.Attach(ctx, "lite", "sqlite", path, false); err != nil {
		if strings.Contains(err.Error(), "extension could not be") {
			t.Skipf("the sqlite extension is not on this machine and could not be fetched: %v", err)
		}
		t.Fatalf("Attach sqlite: %v", err)
	}
	if _, err := db.Change(ctx, "CREATE TABLE lite.notes (id INTEGER PRIMARY KEY, body VARCHAR); INSERT INTO lite.notes VALUES (1, 'a'), (2, 'b')"); err != nil {
		t.Fatalf("Change on sqlite: %v", err)
	}
	_, rows, _, err := db.Select(ctx, "SELECT COUNT(*) FROM lite.notes", 1)
	if err != nil || rows[0][0] != int64(2) {
		t.Errorf("a query over sqlite gave %v (%v)", rows, err)
	}
	described, err := db.Describe(ctx, "lite.notes")
	if err != nil || len(described.Columns) != 2 {
		t.Errorf("Describe(lite.notes) = %+v, %v", described, err)
	}
}

func TestImportFile(t *testing.T) {
	ctx := context.Background()
	db := openTest(t)
	dir := t.TempDir()
	csv := filepath.Join(dir, "people's list.csv")
	if err := os.WriteFile(csv, []byte("id,name,joined\n1,Ana,2024-01-05\n2,\"Ben, Jr\",2024-02-11\n3,Cy,\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	var heard []string
	db.OnChange(func(summary string) { heard = append(heard, summary) })
	rows, err := db.ImportFile(ctx, csv, "people")
	if err != nil {
		t.Fatalf("ImportFile: %v", err)
	}
	if rows != 3 {
		t.Errorf("imported %d rows, want 3", rows)
	}
	if len(heard) != 1 || heard[0] != "imported 3 rows into table people" {
		t.Errorf("OnChange heard %v", heard)
	}
	described, err := db.Describe(ctx, "people")
	if err != nil {
		t.Fatal(err)
	}
	var shape []string
	for _, c := range described.Columns {
		shape = append(shape, c.Name+" "+c.Type)
	}
	if got := strings.Join(shape, ", "); got != "id BIGINT, name VARCHAR, joined DATE" {
		t.Errorf("columns: %s", got)
	}
	if described.Rows != 3 || described.Kind != "table" {
		t.Errorf("Describe says %d rows of kind %s", described.Rows, described.Kind)
	}

	jsonPath := filepath.Join(dir, "events.json")
	if err := os.WriteFile(jsonPath, []byte(`[{"id":1,"kind":"open"},{"id":2,"kind":"close"}]`), 0o600); err != nil {
		t.Fatal(err)
	}
	if rows, err := db.ImportFile(ctx, jsonPath, "events"); err != nil || rows != 2 {
		t.Errorf("ImportFile of JSON = %d, %v", rows, err)
	}

	for _, bad := range []struct{ path, table string }{{csv, "people"}, {csv, "bad name"}, {csv, `x"; DROP TABLE people; --`}, {filepath.Join(dir, "missing.csv"), "missing"}, {filepath.Join(dir, "notes.docx"), "notes"}} {
		if _, err := db.ImportFile(ctx, bad.path, bad.table); err == nil {
			t.Errorf("ImportFile(%q, %q) succeeded", bad.path, bad.table)
		}
	}
	if n := count(t, db, "people"); n != 3 {
		t.Errorf("people holds %d rows, want 3", n)
	}
}

func TestTablesAndDescribe(t *testing.T) {
	ctx := context.Background()
	db := openTest(t)
	if tables, err := db.Tables(ctx); err != nil || len(tables) != 0 {
		t.Errorf("an empty database lists %v (%v)", tables, err)
	}
	seed(t, db)
	mustChange(t, db, `COMMENT ON TABLE items IS 'What is for sale'; COMMENT ON COLUMN items.price IS 'In euros';
		CREATE SCHEMA archive; CREATE TABLE archive.items (id INTEGER, PRIMARY KEY (id)); DELETE FROM items WHERE id = 3`)
	tables, err := db.Tables(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(tables) != 3 {
		t.Fatalf("got %d tables: %+v", len(tables), tables)
	}
	items, err := db.Describe(ctx, "ITEMS")
	if err != nil {
		t.Fatal(err)
	}
	if items.Schema != "main" || items.Rows != 2 || items.Description != "What is for sale" || len(items.Columns) != 4 {
		t.Errorf("Describe(ITEMS) = %+v", items)
	}
	id, name, price := items.Columns[0], items.Columns[1], items.Columns[2]
	if !id.Key || id.Nullable || id.Type != "INTEGER" || name.Key || name.Nullable || !price.Nullable || price.Type != "DECIMAL(10,2)" || price.Description != "In euros" {
		t.Errorf("columns: %+v", items.Columns)
	}
	if view, err := db.Describe(ctx, "main.cheap"); err != nil || view.Kind != "view" || view.Rows != -1 || len(view.Columns) != 4 {
		t.Errorf("Describe(main.cheap) = %+v, %v", view, err)
	}
	if archived, err := db.Describe(ctx, `"archive"."items"`); err != nil || archived.Schema != "archive" || !archived.Columns[0].Key {
		t.Errorf("Describe(archive.items) = %+v, %v", archived, err)
	}
	for _, missing := range []string{"nowhere", "a.b.c.d", "", "items; DROP TABLE items"} {
		if _, err := db.Describe(ctx, missing); codeOf(err) != CodeUnknownTable {
			t.Errorf("Describe(%q) = %v, want UNKNOWN_TABLE", missing, err)
		}
	}
}

func TestInMemoryDatabase(t *testing.T) {
	db, err := Open("")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Change(context.Background(), "CREATE TABLE t (id INTEGER); INSERT INTO t VALUES (1), (2)"); err != nil {
		t.Fatal(err)
	}
	// Every connection of the pool sees the same in-memory database.
	for i := 0; i < 8; i++ {
		if n := count(t, db, "t"); n != 2 {
			t.Fatalf("t holds %d rows, want 2", n)
		}
	}
}
