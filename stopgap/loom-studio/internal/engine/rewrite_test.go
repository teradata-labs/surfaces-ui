package engine

import (
	"reflect"
	"strings"
	"testing"

	surfacesv1 "github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1"
)

func sv(s string) *surfacesv1.Value {
	return &surfacesv1.Value{Kind: &surfacesv1.Value_StringValue{StringValue: s}}
}
func iv(n int64) *surfacesv1.Value {
	return &surfacesv1.Value{Kind: &surfacesv1.Value_IntValue{IntValue: n}}
}
func dv(n float64) *surfacesv1.Value {
	return &surfacesv1.Value{Kind: &surfacesv1.Value_DoubleValue{DoubleValue: n}}
}
func filter(column string, op surfacesv1.FilterOperator, values ...*surfacesv1.Value) *surfacesv1.Filter {
	return &surfacesv1.Filter{Column: column, Operator: op, Values: values}
}
func agg(fn surfacesv1.AggregateFunction, column, alias string) *surfacesv1.Aggregate {
	return &surfacesv1.Aggregate{Function: fn, Column: column, Alias: alias}
}

const base = "SELECT * FROM t"
const from = ` FROM (SELECT * FROM t) AS "_sf"`

func TestRewriteQuery(t *testing.T) {
	tests := []struct {
		name    string
		query   *surfacesv1.ViewQuery
		sql     string
		params  []any
		mode    surfacesv1.RewriteMode
		notices []string
	}{
		{
			name:  "untouched runs the base query as written, without its semicolon",
			query: &surfacesv1.ViewQuery{BaseSql: "  SELECT * FROM t ; \n"},
			sql:   "SELECT * FROM t", mode: surfacesv1.RewriteMode_REWRITE_MODE_NONE,
		},
		{
			name:  "comparison operators bind their value",
			query: &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("x")), filter("b", surfacesv1.FilterOperator_FILTER_OPERATOR_NEQ, iv(2)), filter("c", surfacesv1.FilterOperator_FILTER_OPERATOR_LT, dv(1.5)), filter("d", surfacesv1.FilterOperator_FILTER_OPERATOR_LTE, iv(4)), filter("e", surfacesv1.FilterOperator_FILTER_OPERATOR_GT, iv(5)), filter("f", surfacesv1.FilterOperator_FILTER_OPERATOR_GTE, iv(6))}},
			sql:   `SELECT *` + from + ` WHERE "a" = ? AND "b" <> ? AND "c" < ? AND "d" <= ? AND "e" > ? AND "f" >= ?`, params: []any{"x", int64(2), 1.5, int64(4), int64(5), int64(6)},
		},
		{
			name:  "IN, NOT IN and BETWEEN bind each value",
			query: &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_IN, sv("x"), sv("y")), filter("b", surfacesv1.FilterOperator_FILTER_OPERATOR_NOT_IN, iv(1)), filter("c", surfacesv1.FilterOperator_FILTER_OPERATOR_BETWEEN, iv(1), iv(9))}},
			sql:   `SELECT *` + from + ` WHERE "a" IN (?, ?) AND "b" NOT IN (?) AND "c" BETWEEN ? AND ?`, params: []any{"x", "y", int64(1), int64(1), int64(9)},
		},
		{
			name:  "text matches escape the wildcards and ignore case",
			query: &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_CONTAINS, sv(`100%_d\`)), filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_STARTS_WITH, sv("ap")), filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_ENDS_WITH, sv("le"))}},
			sql:   `SELECT *` + from + ` WHERE LOWER("a") LIKE LOWER(?) ESCAPE '\' AND LOWER("a") LIKE LOWER(?) ESCAPE '\' AND LOWER("a") LIKE LOWER(?) ESCAPE '\'`, params: []any{`%100\%\_d\\%`, "ap%", "%le"},
		},
		{
			name:  "null checks take no value",
			query: &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_IS_NULL), filter(`b"c`, surfacesv1.FilterOperator_FILTER_OPERATOR_IS_NOT_NULL)}},
			sql:   `SELECT *` + from + ` WHERE "a" IS NULL AND "b""c" IS NOT NULL`,
		},
		{
			name: "sorts carry their null order",
			query: &surfacesv1.ViewQuery{BaseSql: base, Sorts: []*surfacesv1.Sort{
				{Column: "a", Direction: surfacesv1.SortDirection_SORT_DIRECTION_DESC, Nulls: surfacesv1.NullOrder_NULL_ORDER_FIRST},
				{Column: "b", Nulls: surfacesv1.NullOrder_NULL_ORDER_LAST},
				{Column: "c", Direction: surfacesv1.SortDirection_SORT_DIRECTION_ASC},
			}},
			sql: `SELECT *` + from + ` ORDER BY "a" DESC NULLS FIRST, "b" ASC NULLS LAST, "c" ASC`,
		},
		{
			name:  "columns are selected in the order asked",
			query: &surfacesv1.ViewQuery{BaseSql: base, Columns: []string{"b", "a"}},
			sql:   `SELECT "b", "a"` + from,
		},
		{
			name:  "a page with a sort is limit and offset",
			query: &surfacesv1.ViewQuery{BaseSql: base, Sorts: []*surfacesv1.Sort{{Column: "a"}}, Page: &surfacesv1.Paging{Limit: 5, Offset: 10}},
			sql:   `SELECT *` + from + ` ORDER BY "a" ASC LIMIT 5 OFFSET 10`,
		},
		{
			name:  "a page without a sort is flagged",
			query: &surfacesv1.ViewQuery{BaseSql: base, Page: &surfacesv1.Paging{Limit: 5}},
			sql:   `SELECT *` + from + ` LIMIT 5`, notices: []string{"UNSTABLE_PAGE_ORDER"},
		},
		{
			name:  "a cursor wins over the offset",
			query: &surfacesv1.ViewQuery{BaseSql: base, Sorts: []*surfacesv1.Sort{{Column: "a"}}, Page: &surfacesv1.Paging{Limit: 5, Offset: 99, Cursor: encodeCursor(20)}},
			sql:   `SELECT *` + from + ` ORDER BY "a" ASC LIMIT 5 OFFSET 20`,
		},
		{
			name:  "parameters of the base query come before filter values",
			query: &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM t WHERE x > ?", Parameters: []*surfacesv1.Value{iv(3)}, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("x"))}},
			sql:   `SELECT * FROM (SELECT * FROM t WHERE x > ?) AS "_sf" WHERE "a" = ?`, params: []any{int64(3), "x"},
		},
		{
			name:  "a base query with numbered parameters gets numbered placeholders after its own",
			query: &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM t WHERE x > $1 AND y < $1", Parameters: []*surfacesv1.Value{iv(3)}, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_IN, sv("x"), sv("y"))}},
			sql:   `SELECT * FROM (SELECT * FROM t WHERE x > $1 AND y < $1) AS "_sf" WHERE "a" IN ($2, $3)`, params: []any{int64(3), "x", "y"},
		},
		{
			name: "grouping with every aggregate",
			query: &surfacesv1.ViewQuery{BaseSql: base, GroupBy: []string{"g"}, Aggregates: []*surfacesv1.Aggregate{
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "", "n"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "x", "filled"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT_DISTINCT, "x", "d"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_SUM, "x", "s"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_AVG, "x", "a"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MIN, "x", "lo"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MAX, "x", "hi"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MEDIAN, "x", "med"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_STDDEV, "x", "sd"),
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_VARIANCE, "x", "var"),
				{Function: surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_PERCENTILE, Column: "x", Alias: "p90", Percentile: 0.9},
				agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_APPROX_COUNT_DISTINCT, "x", "ad"),
			}},
			sql: `SELECT * FROM (SELECT "g", COUNT(*) AS "n", COUNT("x") AS "filled", COUNT(DISTINCT "x") AS "d", SUM("x") AS "s", AVG("x") AS "a", MIN("x") AS "lo", MAX("x") AS "hi", MEDIAN("x") AS "med", STDDEV_SAMP("x") AS "sd", VAR_SAMP("x") AS "var", QUANTILE_CONT("x", 0.9) AS "p90", APPROX_COUNT_DISTINCT("x") AS "ad"` + from + ` GROUP BY "g") AS "_ag"`,
		},
		{
			name: "filters apply before grouping, sorts and the page after",
			query: &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("x", surfacesv1.FilterOperator_FILTER_OPERATOR_GT, iv(1))}, GroupBy: []string{"g"},
				Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "", "n")},
				Sorts:      []*surfacesv1.Sort{{Column: "n", Direction: surfacesv1.SortDirection_SORT_DIRECTION_DESC}}, Page: &surfacesv1.Paging{Limit: 2}},
			sql: `SELECT * FROM (SELECT "g", COUNT(*) AS "n"` + from + ` WHERE "x" > ? GROUP BY "g") AS "_ag" ORDER BY "n" DESC LIMIT 2`, params: []any{int64(1)},
		},
		{
			name: "time buckets truncate, and weeks are DuckDB's Monday weeks",
			query: &surfacesv1.ViewQuery{BaseSql: base, Buckets: []*surfacesv1.Bucket{
				{Column: "at", Alias: "week", By: &surfacesv1.Bucket_Grain{Grain: surfacesv1.TimeGrain_TIME_GRAIN_WEEK}},
				{Column: "at", Alias: "quarter", By: &surfacesv1.Bucket_Grain{Grain: surfacesv1.TimeGrain_TIME_GRAIN_QUARTER}},
			}, Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "", "n")}},
			sql: `SELECT * FROM (SELECT DATE_TRUNC('week', "at") AS "week", DATE_TRUNC('quarter', "at") AS "quarter", COUNT(*) AS "n"` + from + ` GROUP BY DATE_TRUNC('week', "at"), DATE_TRUNC('quarter', "at")) AS "_ag"`,
		},
		{
			name: "numeric bins give the lower edge, and the alias defaults to the column",
			query: &surfacesv1.ViewQuery{BaseSql: base, Buckets: []*surfacesv1.Bucket{{Column: "price", By: &surfacesv1.Bucket_BinWidth{BinWidth: 2.5}}},
				Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "", "n")}},
			sql: `SELECT * FROM (SELECT FLOOR("price" / 2.5) * 2.5 AS "price", COUNT(*) AS "n"` + from + ` GROUP BY FLOOR("price" / 2.5) * 2.5) AS "_ag"`,
		},
		{
			name: "a derived measure is written from its aggregates, with a guarded floating point division",
			query: &surfacesv1.ViewQuery{BaseSql: base, Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_SUM, "r", "refunded"), agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_SUM, "v", "revenue")},
				Derived: []*surfacesv1.DerivedMeasure{{Alias: "rate", Expression: "refunded / revenue * 100"}}},
			sql: `SELECT * FROM (SELECT SUM("r") AS "refunded", SUM("v") AS "revenue", ((CAST((SUM("r")) AS DOUBLE) / NULLIF((SUM("v")), 0)) * 100) AS "rate"` + from + `) AS "_ag"`,
		},
		{
			name:  "a sample is taken from the filtered rows with a fixed seed, and honours the limit",
			query: &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("x"))}, Sample: &surfacesv1.Sample{Rows: 500}, Page: &surfacesv1.Paging{Limit: 100}},
			sql:   `SELECT * FROM (SELECT *` + from + ` WHERE "a" = ?) AS "_sf" USING SAMPLE reservoir(100 ROWS) REPEATABLE (1)`, params: []any{"x"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := rewriteQuery(tt.query, false)
			if err != nil {
				t.Fatalf("rewriteQuery: %v", err)
			}
			if got.SQL != tt.sql {
				t.Errorf("sql\n got: %s\nwant: %s", got.SQL, tt.sql)
			}
			if len(got.Params) != len(tt.params) || (len(tt.params) > 0 && !reflect.DeepEqual(got.Params, tt.params)) {
				t.Errorf("params got %#v want %#v", got.Params, tt.params)
			}
			wantMode := tt.mode
			if wantMode == 0 {
				wantMode = surfacesv1.RewriteMode_REWRITE_MODE_PARSED
			}
			if got.Mode != wantMode {
				t.Errorf("mode got %v want %v", got.Mode, wantMode)
			}
			var codes []string
			for _, n := range got.Notices {
				codes = append(codes, n.GetCode())
			}
			if !reflect.DeepEqual(codes, tt.notices) {
				t.Errorf("notices got %v want %v", codes, tt.notices)
			}
		})
	}
}

func TestRewritePeeksOneRowPastThePage(t *testing.T) {
	got, err := rewriteQuery(&surfacesv1.ViewQuery{BaseSql: base, Sorts: []*surfacesv1.Sort{{Column: "a"}}, Page: &surfacesv1.Paging{Limit: 5, Offset: 10}}, true)
	if err != nil {
		t.Fatal(err)
	}
	if !got.Peeked || !strings.HasSuffix(got.SQL, "LIMIT 6 OFFSET 10") || !strings.HasSuffix(got.Shown, "LIMIT 5 OFFSET 10") {
		t.Errorf("peeked %v sql %q shown %q", got.Peeked, got.SQL, got.Shown)
	}
}

func TestRewriteRefusals(t *testing.T) {
	count := agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "", "n")
	tests := []struct {
		name  string
		query *surfacesv1.ViewQuery
		code  string
		says  string
	}{
		{"an empty base query", &surfacesv1.ViewQuery{BaseSql: " ; "}, CodeSyntax, "empty"},
		{"a filter with no operator", &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{{Column: "a"}}}, CodeInvalidView, "no operator"},
		{"a comparison with no value", &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ)}}, CodeInvalidView, "needs 1 value."},
		{"BETWEEN with one value", &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_BETWEEN, iv(1))}}, CodeInvalidView, "needs 2 values."},
		{"IN with no values", &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_IN)}}, CodeInvalidView, "no values"},
		{"a value with nothing in it", &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, &surfacesv1.Value{})}}, CodeInvalidView, "missing"},
		{"an empty column name", &surfacesv1.ViewQuery{BaseSql: base, Columns: []string{""}}, CodeInvalidView, "empty"},
		{"an aggregate with no alias", &surfacesv1.ViewQuery{BaseSql: base, Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "", "")}}, CodeInvalidView, "needs a name"},
		{"SUM with no column", &surfacesv1.ViewQuery{BaseSql: base, Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_SUM, "", "s")}}, CodeInvalidView, "needs a column"},
		{"an aggregate with no function", &surfacesv1.ViewQuery{BaseSql: base, Aggregates: []*surfacesv1.Aggregate{{Column: "x", Alias: "s"}}}, CodeInvalidView, "no function"},
		{"a percentile past 1", &surfacesv1.ViewQuery{BaseSql: base, Aggregates: []*surfacesv1.Aggregate{{Function: surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_PERCENTILE, Column: "x", Alias: "p", Percentile: 1.5}}}, CodeInvalidView, "between 0 and 1"},
		{"two outputs with one name", &surfacesv1.ViewQuery{BaseSql: base, GroupBy: []string{"N"}, Aggregates: []*surfacesv1.Aggregate{count}}, CodeInvalidView, "different names"},
		{"a bucket with no grain or width", &surfacesv1.ViewQuery{BaseSql: base, Buckets: []*surfacesv1.Bucket{{Column: "at"}}}, CodeInvalidView, "time grain or a bin width"},
		{"a bin width of zero", &surfacesv1.ViewQuery{BaseSql: base, Buckets: []*surfacesv1.Bucket{{Column: "x", By: &surfacesv1.Bucket_BinWidth{BinWidth: 0}}}}, CodeInvalidView, "greater than zero"},
		{"a derived measure with no aggregates", &surfacesv1.ViewQuery{BaseSql: base, Derived: []*surfacesv1.DerivedMeasure{{Alias: "r", Expression: "a / b"}}}, CodeInvalidView, "has none"},
		{"a derived measure naming something else", &surfacesv1.ViewQuery{BaseSql: base, Aggregates: []*surfacesv1.Aggregate{count}, Derived: []*surfacesv1.DerivedMeasure{{Alias: "r", Expression: "n / other"}}}, CodeInvalidView, `"other", which is not an aggregate`},
		{"a derived measure that is not arithmetic", &surfacesv1.ViewQuery{BaseSql: base, Aggregates: []*surfacesv1.Aggregate{count}, Derived: []*surfacesv1.DerivedMeasure{{Alias: "r", Expression: "n; DROP TABLE t"}}}, CodeInvalidView, "cannot be read"},
		{"a sample with grouping", &surfacesv1.ViewQuery{BaseSql: base, Sample: &surfacesv1.Sample{Rows: 5}, Aggregates: []*surfacesv1.Aggregate{count}}, CodeInvalidView, "sample cannot be combined"},
		{"a sample with an offset", &surfacesv1.ViewQuery{BaseSql: base, Sample: &surfacesv1.Sample{Rows: 5}, Page: &surfacesv1.Paging{Offset: 3}}, CodeInvalidView, "sample cannot be combined"},
		{"a cursor that was not given out", &surfacesv1.ViewQuery{BaseSql: base, Page: &surfacesv1.Paging{Limit: 5, Cursor: "nonsense"}}, CodeInvalidView, "cursor"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := rewriteQuery(tt.query, false)
			failure, ok := err.(*QueryError)
			if !ok {
				t.Fatalf("got %v, want a QueryError", err)
			}
			if failure.Code != tt.code || !strings.Contains(failure.Message, tt.says) {
				t.Errorf("got %s %q, want %s containing %q", failure.Code, failure.Message, tt.code, tt.says)
			}
		})
	}
}

func TestCountAndColumnsQueries(t *testing.T) {
	query := &surfacesv1.ViewQuery{BaseSql: base + ";", Filters: []*surfacesv1.Filter{filter("a", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("x"))},
		Sorts: []*surfacesv1.Sort{{Column: "a"}}, Page: &surfacesv1.Paging{Limit: 2, Offset: 4}, Sample: &surfacesv1.Sample{Rows: 3}}
	counted, err := countQuery(query)
	if err != nil {
		t.Fatal(err)
	}
	if want := `SELECT COUNT(*) AS "row_count"` + from + ` WHERE "a" = ?`; counted.SQL != want {
		t.Errorf("count ignores sort, sample and page\n got: %s\nwant: %s", counted.SQL, want)
	}
	grouped, err := countQuery(&surfacesv1.ViewQuery{BaseSql: base, GroupBy: []string{"g"}})
	if err != nil {
		t.Fatal(err)
	}
	if want := `SELECT COUNT(*) AS "row_count" FROM (SELECT "g"` + from + ` GROUP BY "g") AS "_ag"`; grouped.SQL != want {
		t.Errorf("count of a grouped query counts groups\n got: %s\nwant: %s", grouped.SQL, want)
	}
	columns, err := columnsQuery(query)
	if err != nil {
		t.Fatal(err)
	}
	if want := `SELECT *` + from + ` WHERE 1 = 0`; columns.SQL != want || len(columns.Params) != 0 {
		t.Errorf("columns query\n got: %s\nwant: %s", columns.SQL, want)
	}
}

func TestWithoutMissingFilters(t *testing.T) {
	query := &surfacesv1.ViewQuery{BaseSql: base, Filters: []*surfacesv1.Filter{filter("Site", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("x")), filter("day", surfacesv1.FilterOperator_FILTER_OPERATOR_IS_NOT_NULL), filter("Site", surfacesv1.FilterOperator_FILTER_OPERATOR_NEQ, sv("y"))}}
	fewer, notices := withoutMissingFilters(query, []string{"DAY", "total"})
	if len(fewer.GetFilters()) != 1 || fewer.GetFilters()[0].GetColumn() != "day" {
		t.Errorf("kept %v", fewer.GetFilters())
	}
	if len(notices) != 1 || notices[0].GetCode() != "FILTER_COLUMN_MISSING" || !strings.Contains(notices[0].GetMessage(), "Site") {
		t.Errorf("notices %v", notices)
	}
	same, none := withoutMissingFilters(query, []string{"site", "day"})
	if same != query || none != nil {
		t.Errorf("nothing is dropped when every column is there")
	}
}

func TestLexAndTrim(t *testing.T) {
	tests := []struct{ in, want string }{
		{"SELECT 1;", "SELECT 1"},
		{"  SELECT 1 ;; \n", "SELECT 1"},
		{"SELECT 1 -- done\n", "SELECT 1"},
		{"SELECT ';' /* ; */", "SELECT ';'"},
		{"SELECT 1; -- trailing", "SELECT 1"},
		{" ; ", ""},
	}
	for _, tt := range tests {
		if got := trimStatement(tt.in); got != tt.want {
			t.Errorf("trimStatement(%q) = %q, want %q", tt.in, got, tt.want)
		}
	}
	parts := splitStatements(`INSERT INTO t VALUES ('a;b'); -- c;
		UPDATE t SET x = $$;$$ WHERE "a;b" = 1;; DELETE FROM t /* ; */`)
	if len(parts) != 3 {
		t.Fatalf("got %d statements, want 3: %#v", len(parts), parts)
	}
	if !strings.HasPrefix(parts[1].sql, "UPDATE") || !strings.HasPrefix(parts[2].sql, "DELETE") {
		t.Errorf("statements cut in the wrong place: %q, %q", parts[1].sql, parts[2].sql)
	}
	line, column := lineAndColumn("SELECT 1\nFROM   nope", 16)
	if line != 2 || column != 8 {
		t.Errorf("lineAndColumn = %d:%d, want 2:8", line, column)
	}
}
