package engine

import (
	"context"
	"database/sql"
	"encoding/json"
	"regexp"
	"strings"
)

// What a query or a change may not call, whatever else it does.
//
// Pass-through functions hand a string of SQL to an attached database, where
// the read-only check cannot see it (Surfaces UI's rule 8). File functions
// read whatever path they are given. Secret functions describe stored
// credentials. `query` and `query_table` run SQL or name tables from a string,
// which would hide any of the others from this check.
const (
	refusedPassThrough = "pass-through"
	refusedFile        = "file"
	refusedSecret      = "secret"
)

var (
	passThroughFunction = regexp.MustCompile(`^(postgres|mysql|sqlite)_(query|execute|scan|scan_pushdown|attach)$`)
	fileFunctionPrefix  = regexp.MustCompile(`^(read_|parquet_|iceberg_|delta_|ducklake_|sniff_|st_read|shapefile_|excel_|load_)`)
	fileFunctionSuffix  = regexp.MustCompile(`(_scan|_scan_pushdown|_scan_dumb|_query|_execute|_attach)$`)
	fileFunctionNames   = map[string]bool{"glob": true, "getenv": true, "query": true, "query_table": true, "read_duckdb": true, "from_substrait": true, "from_substrait_json": true, "pragma_last_profiling_output": true}
	secretFunctionNames = map[string]bool{"duckdb_secrets": true, "which_secret": true, "duckdb_secret_types": true}
)

// refusedFunction says why a function may not be called, or "" when it may.
func refusedFunction(name string) string {
	lower := strings.ToLower(name)
	switch {
	case passThroughFunction.MatchString(lower):
		return refusedPassThrough
	case secretFunctionNames[lower]:
		return refusedSecret
	case fileFunctionNames[lower], fileFunctionPrefix.MatchString(lower), fileFunctionSuffix.MatchString(lower):
		return refusedFile
	}
	return ""
}

func refusal(kind string) *QueryError {
	switch kind {
	case refusedPassThrough:
		return newQueryError(CodeUnsupported, "Queries cannot send SQL straight to an attached database. Name its tables instead, e.g. pg.sales.orders.")
	case refusedSecret:
		return newQueryError(CodeUnsupported, "Queries cannot read connection secrets.")
	}
	return newQueryError(CodePermission, "Queries cannot read files or the environment. Import the file into a table first, then query the table.")
}

var fileLike = regexp.MustCompile(`(?i)[/\\:*?\[]|\.(csv|tsv|txt|psv|parquet|pq|json|jsonl|ndjson|geojson|db|ddb|duckdb|sqlite|sqlite3|xlsx|xls|avro|arrow|ipc|feather|shp|gz|zst|bz2|lz4)$|\.(csv|tsv|parquet|json|jsonl|ndjson)\.`)

// looksLikeFile is true for a table name DuckDB would read as a path when no
// table has it: `FROM 'sales.csv'`, `FROM "s3://bucket/x.parquet"`, and also
// the unquoted `FROM sales.csv`.
func looksLikeFile(name string) bool {
	return fileLike.MatchString(name)
}

type querier interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

// tableExists reports whether a table or view answers to the name as a query
// would write it (one, two or three parts).
func tableExists(ctx context.Context, q querier, parts []string) (bool, error) {
	const all = `(SELECT database_name AS d, schema_name AS s, table_name AS t FROM duckdb_tables() UNION ALL SELECT database_name, schema_name, view_name FROM duckdb_views())`
	var where string
	var args []any
	switch len(parts) {
	case 1:
		where = `lower(t) = lower(?) AND (d = current_database() AND s = current_schema() OR d = 'temp')`
		args = []any{parts[0]}
	case 2:
		where = `lower(t) = lower(?) AND (lower(s) = lower(?) AND d = current_database() OR lower(d) = lower(?))`
		args = []any{parts[1], parts[0], parts[0]}
	case 3:
		where = `lower(t) = lower(?) AND lower(s) = lower(?) AND lower(d) = lower(?)`
		args = []any{parts[2], parts[1], parts[0]}
	default:
		return false, nil
	}
	var n int64
	if err := q.QueryRowContext(ctx, `SELECT COUNT(*) FROM `+all+` WHERE `+where, args...).Scan(&n); err != nil {
		return false, engineError(ctx, err, 0)
	}
	return n > 0, nil
}

// serialized is the answer of DuckDB's json_serialize_sql, which accepts only SELECT statements.
type serialized struct {
	Error      bool              `json:"error"`
	ErrorType  string            `json:"error_type"`
	Message    string            `json:"error_message"`
	Subtype    string            `json:"error_subtype"`
	Position   json.RawMessage   `json:"position"`
	Statements []json.RawMessage `json:"statements"`
}

// inspectSelect checks that sql is exactly one SELECT or WITH statement that
// calls no refused function and names no file as a table. It reads the
// statement's syntax tree from DuckDB, so text inside strings and comments
// cannot fool it.
func inspectSelect(ctx context.Context, q querier, text string) error {
	trimmed := trimStatement(text)
	if trimmed == "" {
		return newQueryError(CodeSyntax, "The query is empty.")
	}
	var raw string
	if err := q.QueryRowContext(ctx, `SELECT CAST(json_serialize_sql(?) AS VARCHAR)`, trimmed).Scan(&raw); err != nil {
		return engineError(ctx, err, 0)
	}
	var tree serialized
	if err := json.Unmarshal([]byte(raw), &tree); err != nil {
		return newQueryError(CodeSyntax, "The query could not be read.")
	}
	if tree.Error {
		if tree.ErrorType == "parser" {
			failure := newQueryError(CodeSyntax, "Parser error: "+firstLine(tree.Message))
			failure.EngineCode = tree.Subtype
			var position int
			var asText string
			if json.Unmarshal(tree.Position, &position) == nil {
				failure.Position = position
			} else if json.Unmarshal(tree.Position, &asText) == nil {
				if n, ok := atoi(asText); ok {
					failure.Position = n
				}
			}
			if failure.Position >= 0 {
				offset := strings.Index(text, trimmed)
				if offset < 0 {
					offset = 0
				}
				failure.Line, failure.Column = lineAndColumn(text, offset+failure.Position)
			}
			return failure
		}
		// DuckDB serializes SELECT statements only: anything else is not a query.
		if len(splitStatements(trimmed)) > 1 {
			return newQueryError(CodeMultipleStatements, "Only one statement can run at a time.")
		}
		return newQueryError(CodeNotReadOnly, "Only queries (SELECT or WITH) can run here.")
	}
	if len(tree.Statements) == 0 {
		return newQueryError(CodeSyntax, "The query is empty.")
	}
	if len(tree.Statements) > 1 {
		return newQueryError(CodeMultipleStatements, "Only one statement can run at a time.")
	}
	var node any
	if err := json.Unmarshal(tree.Statements[0], &node); err != nil {
		return newQueryError(CodeSyntax, "The query could not be read.")
	}
	var found treeFacts
	walkTree(node, &found)
	if found.writes {
		return newQueryError(CodeNotReadOnly, "Only queries (SELECT or WITH) can run here; this one changes data inside a WITH clause.")
	}
	if found.refused != "" {
		return refusal(found.refused)
	}
	for _, parts := range found.tables {
		if !looksLikeFile(strings.Join(parts, ".")) {
			continue
		}
		exists, err := tableExists(ctx, q, parts)
		if err != nil {
			return err
		}
		if !exists {
			return refusal(refusedFile)
		}
	}
	return nil
}

// treeFacts is what a walk of a serialized statement finds.
type treeFacts struct {
	// writes is true when a query node is not a query: DuckDB serializes
	// `WITH x AS (DELETE ... RETURNING ...) SELECT ...` as a SELECT.
	writes bool
	// refused is why the first refused function may not be called.
	refused string
	// tables are the names used as tables, in their parts.
	tables [][]string
}

// queryNodes are the node types that only read.
var queryNodes = map[string]bool{"SELECT_NODE": true, "SET_OPERATION_NODE": true, "RECURSIVE_CTE_NODE": true, "CTE_NODE": true}

// walkTree visits every node of a serialized statement.
func walkTree(node any, found *treeFacts) {
	switch value := node.(type) {
	case []any:
		for _, item := range value {
			walkTree(item, found)
		}
	case map[string]any:
		kind, _ := value["type"].(string)
		// Every query node carries its common table expressions; one that is not a query is a write.
		if _, isQueryNode := value["cte_map"]; isQueryNode && !queryNodes[kind] {
			found.writes = true
		}
		if strings.HasSuffix(kind, "_QUERY_NODE") {
			found.writes = true
		}
		if name, ok := value["function_name"].(string); ok && found.refused == "" {
			found.refused = refusedFunction(name)
		}
		switch kind {
		case "BASE_TABLE":
			var parts []string
			for _, key := range []string{"catalog_name", "schema_name", "table_name"} {
				if part, ok := value[key].(string); ok && part != "" {
					parts = append(parts, part)
				}
			}
			if len(parts) > 0 {
				found.tables = append(found.tables, parts)
			}
		case "SHOW_REF":
			// DESCRIBE and SUMMARIZE name what they read, sometimes still in its quotes.
			if name, ok := value["table_name"].(string); ok && name != "" {
				if parts, ok := splitName(name); ok {
					found.tables = append(found.tables, parts)
				} else {
					found.tables = append(found.tables, []string{name})
				}
			}
		}
		for _, child := range value {
			walkTree(child, found)
		}
	}
}

func firstLine(text string) string {
	return strings.TrimSpace(strings.SplitN(text, "\n", 2)[0])
}

func atoi(text string) (int, bool) {
	n := 0
	if text == "" {
		return 0, false
	}
	for _, r := range text {
		if r < '0' || r > '9' {
			return 0, false
		}
		n = n*10 + int(r-'0')
	}
	return n, true
}

// ---- statements that change the database ----
//
// DuckDB cannot serialize these, so they are checked as tokens: by their
// first word, by every function they call, and by every table they name.

// changeVerbs are the first words a change may start with.
var changeVerbs = map[string]bool{"create": true, "alter": true, "drop": true, "insert": true, "update": true, "delete": true, "truncate": true, "merge": true, "comment": true}

// fromListEnds are the words that end a FROM list at its own depth.
var fromListEnds = map[string]bool{"where": true, "group": true, "order": true, "having": true, "limit": true, "qualify": true, "window": true, "union": true, "except": true, "intersect": true, "select": true, "values": true, "set": true, "returning": true, "offset": true}

// statementVerb is the word that says what a statement does: its first word,
// or for one that starts with WITH, the INSERT, UPDATE, DELETE or MERGE after
// its common table expressions ("select" when there is none).
func statementVerb(tokens []token) string {
	if len(tokens) == 0 || tokens[0].kind != tokWord {
		return ""
	}
	if tokens[0].val != "with" {
		return tokens[0].val
	}
	depth := 0
	for _, t := range tokens[1:] {
		switch {
		case t.isPunct("("):
			depth++
		case t.isPunct(")"):
			depth--
		case depth == 0 && t.kind == tokWord && (t.val == "insert" || t.val == "update" || t.val == "delete" || t.val == "merge"):
			return t.val
		case depth == 0 && t.kind == tokWord && t.val == "select":
			return "select"
		}
	}
	return "select"
}

// tableRef is a name written where a table goes, with its parts.
type tableRef struct {
	parts []string
}

// noTableAfterFrom are functions whose arguments use the word FROM for something other than a table.
var noTableAfterFrom = map[string]bool{"extract": true, "substring": true, "trim": true, "overlay": true, "position": true}

// ddlBeforeTable are the words after which TABLE names a table being made or
// dropped, not one being read (`TABLE x` alone is short for SELECT * FROM x).
var ddlBeforeTable = map[string]bool{"create": true, "replace": true, "temp": true, "temporary": true, "drop": true, "alter": true, "truncate": true, "on": true, "persistent": true, "unlogged": true}

// scanStatement finds the refused function a statement calls, if any, and the
// names it reads as tables: after FROM, JOIN, USING, PIVOT, UNPIVOT and a bare
// TABLE, and after each comma of a FROM list.
func scanStatement(tokens []token) (refused string, tables []tableRef) {
	type frame struct {
		inFrom bool
		// plain is false inside EXTRACT(... FROM ...) and its like.
		plain bool
	}
	stack := []frame{{plain: true}}
	top := func() *frame { return &stack[len(stack)-1] }
	expectTable := false
	for i := 0; i < len(tokens); i++ {
		t := tokens[i]
		// A name followed by "(" is a call.
		if t.isName() && i+1 < len(tokens) && tokens[i+1].isPunct("(") {
			if why := refusedFunction(t.val); why != "" && refused == "" {
				refused = why
			}
		}
		switch {
		case t.isPunct("("):
			plain := !(i > 0 && tokens[i-1].kind == tokWord && noTableAfterFrom[tokens[i-1].val])
			stack = append(stack, frame{plain: plain})
			expectTable = false
			continue
		case t.isPunct(")"):
			if len(stack) > 1 {
				stack = stack[:len(stack)-1]
			}
			expectTable = false
			continue
		case t.kind == tokWord && (t.val == "from" || t.val == "join"):
			if top().plain {
				top().inFrom = true
				expectTable = true
			}
			continue
		case t.kind == tokWord && (t.val == "using" || t.val == "pivot" || t.val == "unpivot"):
			expectTable = true
			continue
		case t.kind == tokWord && t.val == "table":
			expectTable = !(i > 0 && tokens[i-1].kind == tokWord && ddlBeforeTable[tokens[i-1].val])
			continue
		case t.kind == tokWord && fromListEnds[t.val]:
			top().inFrom = false
			expectTable = false
			continue
		case t.isPunct(","):
			expectTable = top().inFrom
			continue
		}
		if !expectTable {
			continue
		}
		expectTable = false
		// A string where a table goes is a file to DuckDB.
		if t.kind == tokString {
			tables = append(tables, tableRef{parts: []string{t.val}})
			continue
		}
		if !t.isName() {
			continue
		}
		// Words that may come between the keyword and the name.
		if t.kind == tokWord && (t.val == "lateral" || t.val == "only") {
			expectTable = true
			continue
		}
		parts := []string{t.val}
		if t.kind == tokWord {
			parts[0] = t.text
		}
		for i+2 < len(tokens) && tokens[i+1].isPunct(".") && tokens[i+2].isName() {
			next := tokens[i+2]
			if next.kind == tokWord {
				parts = append(parts, next.text)
			} else {
				parts = append(parts, next.val)
			}
			i += 2
		}
		// A call such as range(3) is a function, already checked above.
		if len(parts) == 1 && i+1 < len(tokens) && tokens[i+1].isPunct("(") {
			continue
		}
		tables = append(tables, tableRef{parts: parts})
	}
	return refused, tables
}

// checkChange refuses a statement that is not a plain change to tables: its
// first word must be one of allowed, it may call no refused function, and it
// may name no file where a table goes.
func checkChange(ctx context.Context, q querier, stmt statementText, allowed map[string]bool, refusedMessage string) (verb string, err error) {
	verb = statementVerb(stmt.tokens)
	if !allowed[verb] {
		return verb, newQueryError(CodeUnsupported, refusedMessage)
	}
	// CREATE SECRET and friends hold credentials; they are not table changes.
	if verb == "create" || verb == "drop" || verb == "alter" {
		for _, t := range stmt.tokens[1:min(len(stmt.tokens), 5)] {
			if t.isWord("secret") {
				return verb, newQueryError(CodeUnsupported, "Secrets are not set through SQL here.")
			}
		}
	}
	refused, tables := scanStatement(stmt.tokens)
	if refused != "" {
		failure := refusal(refused)
		if refused == refusedFile {
			failure = newQueryError(CodePermission, "A change cannot read or write files. Import a file with the import tool, then use its table.")
		}
		return verb, failure
	}
	for _, ref := range tables {
		if !looksLikeFile(strings.Join(ref.parts, ".")) {
			continue
		}
		exists, err := tableExists(ctx, q, ref.parts)
		if err != nil {
			return verb, err
		}
		if !exists {
			return verb, newQueryError(CodePermission, "A change cannot read or write files. Import a file with the import tool, then use its table.")
		}
	}
	return verb, nil
}
