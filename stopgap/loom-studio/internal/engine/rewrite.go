package engine

import (
	"encoding/base64"
	"fmt"
	"math"
	"strconv"
	"strings"

	surfacesv1 "github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1"
)

// This file turns a ViewQuery into DuckDB SQL: the behaviour of Surfaces UI's
// packages/sql/src/rewrite.ts for the DuckDB dialect, written fresh in Go.
// The base query is kept as written inside a derived table; filters, grouping,
// sorts and the page are applied around it. Values are always bound.

const (
	baseAlias    = `"_sf"`
	groupedAlias = `"_ag"`
)

// rewritten is SQL ready for the engine.
type rewritten struct {
	// SQL to run, with placeholders.
	SQL string
	// Shown is the SQL that produces exactly the rows returned, for "show SQL".
	// It differs from SQL only when one row more was asked for to learn whether a next page exists.
	Shown   string
	Params  []any
	Mode    surfacesv1.RewriteMode
	Notices []*surfacesv1.Notice
	// Limit is the page size asked for, and Offset where the page starts.
	Limit  uint32
	Offset uint64
	// Peeked is true when SQL asks for Limit+1 rows.
	Peeked bool
}

func invalidView(format string, args ...any) *QueryError {
	return newQueryError(CodeInvalidView, fmt.Sprintf(format, args...))
}

func quoteColumn(name string) (string, error) {
	if name == "" {
		return "", invalidView("A column name is empty.")
	}
	return quoteIdent(name), nil
}

// paramValue is the Go value bound for a Value of the contract.
func paramValue(value *surfacesv1.Value) (any, error) {
	switch kind := value.GetKind().(type) {
	case *surfacesv1.Value_StringValue:
		return kind.StringValue, nil
	case *surfacesv1.Value_IntValue:
		return kind.IntValue, nil
	case *surfacesv1.Value_DoubleValue:
		return kind.DoubleValue, nil
	case *surfacesv1.Value_BoolValue:
		return kind.BoolValue, nil
	case *surfacesv1.Value_TemporalValue:
		return kind.TemporalValue, nil
	case *surfacesv1.Value_DecimalValue:
		return kind.DecimalValue, nil
	}
	return nil, invalidView("A filter or parameter value is missing.")
}

// binder hands out placeholders and keeps the values in their order. A base
// query that numbers its parameters ($1) gets numbered placeholders after its
// own, so the two styles are never mixed in one statement.
type binder struct {
	params   []any
	numbered bool
}

func (b *binder) bind(value any) string {
	b.params = append(b.params, value)
	if b.numbered {
		return "$" + strconv.Itoa(len(b.params))
	}
	return "?"
}

func formatNumber(value float64) string {
	return strconv.FormatFloat(value, 'f', -1, 64)
}

func escapeLike(text string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(text)
}

func textOf(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case int64:
		return strconv.FormatInt(v, 10)
	case float64:
		return formatNumber(v)
	case bool:
		return strconv.FormatBool(v)
	}
	return fmt.Sprint(value)
}

func predicate(filter *surfacesv1.Filter, b *binder) (string, error) {
	col, err := quoteColumn(filter.GetColumn())
	if err != nil {
		return "", err
	}
	values := filter.GetValues()
	need := func(n int) error {
		if len(values) != n {
			plural := "s"
			if n == 1 {
				plural = ""
			}
			return invalidView("The filter on %s needs %d value%s.", filter.GetColumn(), n, plural)
		}
		return nil
	}
	compare := func(op string) (string, error) {
		if err := need(1); err != nil {
			return "", err
		}
		value, err := paramValue(values[0])
		if err != nil {
			return "", err
		}
		return col + " " + op + " " + b.bind(value), nil
	}
	like := func(before, after string) (string, error) {
		if err := need(1); err != nil {
			return "", err
		}
		value, err := paramValue(values[0])
		if err != nil {
			return "", err
		}
		return "LOWER(" + col + ") LIKE LOWER(" + b.bind(before+escapeLike(textOf(value))+after) + `) ESCAPE '\'`, nil
	}
	switch filter.GetOperator() {
	case surfacesv1.FilterOperator_FILTER_OPERATOR_EQ:
		return compare("=")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_NEQ:
		return compare("<>")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_LT:
		return compare("<")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_LTE:
		return compare("<=")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_GT:
		return compare(">")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_GTE:
		return compare(">=")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_IN, surfacesv1.FilterOperator_FILTER_OPERATOR_NOT_IN:
		if len(values) == 0 {
			return "", invalidView("The filter on %s has no values.", filter.GetColumn())
		}
		marks := make([]string, len(values))
		for i, v := range values {
			value, err := paramValue(v)
			if err != nil {
				return "", err
			}
			marks[i] = b.bind(value)
		}
		not := ""
		if filter.GetOperator() == surfacesv1.FilterOperator_FILTER_OPERATOR_NOT_IN {
			not = "NOT "
		}
		return col + " " + not + "IN (" + strings.Join(marks, ", ") + ")", nil
	case surfacesv1.FilterOperator_FILTER_OPERATOR_BETWEEN:
		if err := need(2); err != nil {
			return "", err
		}
		low, err := paramValue(values[0])
		if err != nil {
			return "", err
		}
		high, err := paramValue(values[1])
		if err != nil {
			return "", err
		}
		first := b.bind(low)
		return col + " BETWEEN " + first + " AND " + b.bind(high), nil
	case surfacesv1.FilterOperator_FILTER_OPERATOR_CONTAINS:
		return like("%", "%")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_STARTS_WITH:
		return like("", "%")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_ENDS_WITH:
		return like("%", "")
	case surfacesv1.FilterOperator_FILTER_OPERATOR_IS_NULL:
		return col + " IS NULL", nil
	case surfacesv1.FilterOperator_FILTER_OPERATOR_IS_NOT_NULL:
		return col + " IS NOT NULL", nil
	}
	return "", invalidView("The filter on %s has no operator.", filter.GetColumn())
}

func orderBy(sorts []*surfacesv1.Sort) (string, error) {
	parts := make([]string, len(sorts))
	for i, sort := range sorts {
		col, err := quoteColumn(sort.GetColumn())
		if err != nil {
			return "", err
		}
		direction := "ASC"
		if sort.GetDirection() == surfacesv1.SortDirection_SORT_DIRECTION_DESC {
			direction = "DESC"
		}
		nulls := ""
		switch sort.GetNulls() {
		case surfacesv1.NullOrder_NULL_ORDER_FIRST:
			nulls = " NULLS FIRST"
		case surfacesv1.NullOrder_NULL_ORDER_LAST:
			nulls = " NULLS LAST"
		}
		parts[i] = col + " " + direction + nulls
	}
	return strings.Join(parts, ", "), nil
}

func notice(severity surfacesv1.NoticeSeverity, code, message string) *surfacesv1.Notice {
	return &surfacesv1.Notice{Severity: severity, Code: code, Message: message}
}

func aggregateExpression(item *surfacesv1.Aggregate) (string, error) {
	if item.GetAlias() == "" {
		return "", invalidView("An aggregate needs a name for its output column.")
	}
	fn := item.GetFunction()
	if item.GetColumn() == "" && fn != surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT {
		return "", invalidView("The aggregate %s needs a column.", item.GetAlias())
	}
	column := "*"
	if item.GetColumn() != "" {
		column = quoteIdent(item.GetColumn())
	}
	switch fn {
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT:
		return "COUNT(" + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT_DISTINCT:
		return "COUNT(DISTINCT " + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_SUM:
		return "SUM(" + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_AVG:
		return "AVG(" + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MIN:
		return "MIN(" + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MAX:
		return "MAX(" + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MEDIAN:
		return "MEDIAN(" + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_STDDEV:
		return "STDDEV_SAMP(" + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_VARIANCE:
		return "VAR_SAMP(" + column + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_PERCENTILE:
		fraction := item.GetPercentile()
		if !(fraction >= 0 && fraction <= 1) {
			return "", invalidView("The percentile for %s must be between 0 and 1.", item.GetAlias())
		}
		return "QUANTILE_CONT(" + column + ", " + formatNumber(fraction) + ")", nil
	case surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_APPROX_COUNT_DISTINCT:
		return "APPROX_COUNT_DISTINCT(" + column + ")", nil
	}
	return "", invalidView("An aggregate has no function.")
}

// derivedMeasure writes a derived measure as SQL: its expression with each
// aggregate's name replaced by the aggregate itself, since one output of a
// SELECT cannot refer to another. The expression is parsed, never pasted. A
// division is done in floating point and by zero gives null.
func derivedMeasure(item *surfacesv1.DerivedMeasure, aggregates []*surfacesv1.Aggregate) (string, error) {
	if item.GetAlias() == "" {
		return "", invalidView("A derived measure needs a name for its output column.")
	}
	tree, err := parseMeasure(item.GetExpression())
	if err != nil {
		return "", invalidView("The calculation for %s cannot be read: %s", item.GetAlias(), err.Error())
	}
	byAlias := map[string]*surfacesv1.Aggregate{}
	for _, a := range aggregates {
		byAlias[a.GetAlias()] = a
	}
	var unknown []string
	for _, name := range tree.names() {
		if _, ok := byAlias[name]; !ok {
			unknown = append(unknown, `"`+name+`"`)
		}
	}
	if len(unknown) > 0 {
		verb := "are not aggregates"
		if len(unknown) == 1 {
			verb = "is not an aggregate"
		}
		return "", invalidView("The calculation for %s uses %s, which %s of this query.", item.GetAlias(), strings.Join(unknown, ", "), verb)
	}
	var failed error
	sql := tree.write(func(name string) string {
		expression, err := aggregateExpression(byAlias[name])
		if err != nil && failed == nil {
			failed = err
		}
		return "(" + expression + ")"
	}, func(left, right string) string {
		return "(CAST(" + left + " AS DOUBLE) / NULLIF(" + right + ", 0))"
	})
	if failed != nil {
		return "", failed
	}
	return sql + " AS " + quoteIdent(item.GetAlias()), nil
}

var grainNames = map[surfacesv1.TimeGrain]string{
	surfacesv1.TimeGrain_TIME_GRAIN_MINUTE:  "minute",
	surfacesv1.TimeGrain_TIME_GRAIN_HOUR:    "hour",
	surfacesv1.TimeGrain_TIME_GRAIN_DAY:     "day",
	surfacesv1.TimeGrain_TIME_GRAIN_WEEK:    "week", // DuckDB's weeks start on Monday (ISO 8601)
	surfacesv1.TimeGrain_TIME_GRAIN_MONTH:   "month",
	surfacesv1.TimeGrain_TIME_GRAIN_QUARTER: "quarter",
	surfacesv1.TimeGrain_TIME_GRAIN_YEAR:    "year",
}

// bucketSQL is the grouping expression for a bucket and the name of its output column.
func bucketSQL(item *surfacesv1.Bucket) (expression, alias string, err error) {
	column, err := quoteColumn(item.GetColumn())
	if err != nil {
		return "", "", err
	}
	alias = item.GetAlias()
	if alias == "" {
		alias = item.GetColumn()
	}
	switch by := item.GetBy().(type) {
	case *surfacesv1.Bucket_Grain:
		name, ok := grainNames[by.Grain]
		if !ok {
			return "", "", invalidView("The bucket on %s has no time grain.", item.GetColumn())
		}
		return "DATE_TRUNC('" + name + "', " + column + ")", alias, nil
	case *surfacesv1.Bucket_BinWidth:
		width := by.BinWidth
		if math.IsNaN(width) || math.IsInf(width, 0) || width <= 0 {
			return "", "", invalidView("The bin width for %s must be greater than zero.", item.GetColumn())
		}
		// DuckDB's / is always a floating point division, so negative values land in the right bin.
		w := formatNumber(width)
		return "FLOOR(" + column + " / " + w + ") * " + w, alias, nil
	}
	return "", "", invalidView("The bucket on %s needs a time grain or a bin width.", item.GetColumn())
}

func isGrouped(query *surfacesv1.ViewQuery) bool {
	return len(query.GetGroupBy()) > 0 || len(query.GetAggregates()) > 0 || len(query.GetBuckets()) > 0
}

// hasViewState is true when the view asks for anything beyond running base_sql as written.
func hasViewState(query *surfacesv1.ViewQuery) bool {
	page := query.GetPage()
	return len(query.GetFilters()) > 0 || len(query.GetSorts()) > 0 || len(query.GetColumns()) > 0 || isGrouped(query) ||
		query.GetSample().GetRows() > 0 || page.GetLimit() > 0 || page.GetOffset() > 0 || page.GetCursor() != ""
}

type wrapped struct {
	inner string
	// from is the FROM clause holding the base query with filters (and grouping) applied.
	from   string
	binder *binder
}

func wrap(query *surfacesv1.ViewQuery, pageOffset uint64) (*wrapped, error) {
	inner := trimStatement(query.GetBaseSql())
	if inner == "" {
		return nil, newQueryError(CodeSyntax, "The query is empty.")
	}
	b := &binder{numbered: hasNumberedParams(lex(inner))}
	for _, p := range query.GetParameters() {
		value, err := paramValue(p)
		if err != nil {
			return nil, err
		}
		b.params = append(b.params, value)
	}
	var conditions []string
	for _, f := range query.GetFilters() {
		condition, err := predicate(f, b)
		if err != nil {
			return nil, err
		}
		conditions = append(conditions, condition)
	}
	from := " FROM (" + inner + ") AS " + baseAlias
	if len(conditions) > 0 {
		from += " WHERE " + strings.Join(conditions, " AND ")
	}
	if sampleRows := query.GetSample().GetRows(); sampleRows > 0 {
		if isGrouped(query) || pageOffset > 0 {
			return nil, invalidView("A sample cannot be combined with grouping or a page offset.")
		}
		rows := sampleRows
		if limit := query.GetPage().GetLimit(); limit > 0 && limit < rows {
			rows = limit
		}
		// DuckDB samples before WHERE, so the filtered rows get their own derived
		// table. The fixed seed keeps a chart the same between two loads.
		from = " FROM (SELECT *" + from + ") AS " + baseAlias + " USING SAMPLE reservoir(" + strconv.FormatUint(uint64(rows), 10) + " ROWS) REPEATABLE (1)"
	}
	if len(query.GetDerived()) > 0 && len(query.GetAggregates()) == 0 {
		return nil, invalidView("A derived measure is worked out from aggregates, and this query has none.")
	}
	if isGrouped(query) {
		// Grouping gets its own derived table so sorting and paging act on the summarised rows by output name.
		var groups, outputs, names []string
		for _, name := range query.GetGroupBy() {
			col, err := quoteColumn(name)
			if err != nil {
				return nil, err
			}
			groups = append(groups, col)
			outputs = append(outputs, col)
			names = append(names, name)
		}
		for _, item := range query.GetBuckets() {
			expression, alias, err := bucketSQL(item)
			if err != nil {
				return nil, err
			}
			groups = append(groups, expression)
			outputs = append(outputs, expression+" AS "+quoteIdent(alias))
			names = append(names, alias)
		}
		for _, item := range query.GetAggregates() {
			expression, err := aggregateExpression(item)
			if err != nil {
				return nil, err
			}
			outputs = append(outputs, expression+" AS "+quoteIdent(item.GetAlias()))
			names = append(names, item.GetAlias())
		}
		for _, item := range query.GetDerived() {
			expression, err := derivedMeasure(item, query.GetAggregates())
			if err != nil {
				return nil, err
			}
			outputs = append(outputs, expression)
			names = append(names, item.GetAlias())
		}
		seen := map[string]bool{}
		for _, name := range names {
			lower := strings.ToLower(name)
			if seen[lower] {
				return nil, invalidView("Grouped and aggregated columns must have different names.")
			}
			seen[lower] = true
		}
		groupBy := ""
		if len(groups) > 0 {
			groupBy = " GROUP BY " + strings.Join(groups, ", ")
		}
		from = " FROM (SELECT " + strings.Join(outputs, ", ") + from + groupBy + ") AS " + groupedAlias
	}
	return &wrapped{inner: inner, from: from, binder: b}, nil
}

const cursorPrefix = "o:"

// encodeCursor is the opaque cursor for the page that starts at offset.
func encodeCursor(offset uint64) string {
	return base64.RawURLEncoding.EncodeToString([]byte(cursorPrefix + strconv.FormatUint(offset, 10)))
}

func decodeCursor(cursor string) (uint64, error) {
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	if err == nil && strings.HasPrefix(string(raw), cursorPrefix) {
		if offset, convErr := strconv.ParseUint(string(raw[len(cursorPrefix):]), 10, 64); convErr == nil {
			return offset, nil
		}
	}
	return 0, invalidView("The page cursor is not one this source gave out.")
}

// pageOf is the limit and offset a query asks for; a cursor wins over the offset.
func pageOf(query *surfacesv1.ViewQuery) (limit uint32, offset uint64, err error) {
	page := query.GetPage()
	limit = page.GetLimit()
	offset = page.GetOffset()
	if cursor := page.GetCursor(); cursor != "" {
		if offset, err = decodeCursor(cursor); err != nil {
			return 0, 0, err
		}
	}
	return limit, offset, nil
}

// rewriteQuery turns grid or chart state into SQL DuckDB can run. With peek,
// a paged query asks for one row more than the page, which the caller drops:
// it says whether there is a next page.
func rewriteQuery(query *surfacesv1.ViewQuery, peek bool) (*rewritten, error) {
	limit, offset, err := pageOf(query)
	if err != nil {
		return nil, err
	}
	w, err := wrap(query, offset)
	if err != nil {
		return nil, err
	}
	sampled := query.GetSample().GetRows() > 0
	untouched := len(query.GetFilters()) == 0 && len(query.GetSorts()) == 0 && len(query.GetColumns()) == 0 &&
		!isGrouped(query) && !sampled && limit == 0 && offset == 0
	if untouched {
		return &rewritten{SQL: w.inner, Shown: w.inner, Params: w.binder.params, Mode: surfacesv1.RewriteMode_REWRITE_MODE_NONE}, nil
	}
	order, err := orderBy(query.GetSorts())
	if err != nil {
		return nil, err
	}
	var notices []*surfacesv1.Notice
	if (limit > 0 || offset > 0) && order == "" && !sampled {
		notices = append(notices, notice(surfacesv1.NoticeSeverity_NOTICE_SEVERITY_WARNING, "UNSTABLE_PAGE_ORDER",
			"Paging without a sort has no fixed order, so rows can repeat or go missing between pages. Sort by a column to make paging stable."))
	}
	columns := "*"
	if len(query.GetColumns()) > 0 {
		quoted := make([]string, len(query.GetColumns()))
		for i, name := range query.GetColumns() {
			if quoted[i], err = quoteColumn(name); err != nil {
				return nil, err
			}
		}
		columns = strings.Join(quoted, ", ")
	}
	sql := "SELECT " + columns + w.from
	if order != "" {
		sql += " ORDER BY " + order
	}
	shown := sql
	peeked := false
	if limit > 0 && !sampled {
		shown += " LIMIT " + strconv.FormatUint(uint64(limit), 10)
		if peek {
			peeked = true
			sql += " LIMIT " + strconv.FormatUint(uint64(limit)+1, 10)
		} else {
			sql = shown
		}
	}
	if offset > 0 {
		tail := " OFFSET " + strconv.FormatUint(offset, 10)
		sql += tail
		shown += tail
	}
	return &rewritten{SQL: sql, Shown: shown, Params: w.binder.params, Mode: surfacesv1.RewriteMode_REWRITE_MODE_PARSED, Notices: notices, Limit: limit, Offset: offset, Peeked: peeked}, nil
}

// countQuery is SQL that counts the rows a view query would return, ignoring sort, sample and paging.
func countQuery(query *surfacesv1.ViewQuery) (*rewritten, error) {
	bare := &surfacesv1.ViewQuery{
		BaseSql: query.GetBaseSql(), Parameters: query.GetParameters(), Filters: query.GetFilters(),
		GroupBy: query.GetGroupBy(), Aggregates: query.GetAggregates(), Buckets: query.GetBuckets(), Derived: query.GetDerived(),
	}
	w, err := wrap(bare, 0)
	if err != nil {
		return nil, err
	}
	sql := `SELECT COUNT(*) AS "row_count"` + w.from
	return &rewritten{SQL: sql, Shown: sql, Params: w.binder.params, Mode: surfacesv1.RewriteMode_REWRITE_MODE_PARSED}, nil
}

// columnsQuery returns no rows but the columns the base query gives, to learn
// which columns a view can be filtered on.
func columnsQuery(query *surfacesv1.ViewQuery) (*rewritten, error) {
	w, err := wrap(&surfacesv1.ViewQuery{BaseSql: query.GetBaseSql(), Parameters: query.GetParameters()}, 0)
	if err != nil {
		return nil, err
	}
	sql := "SELECT *" + w.from + " WHERE 1 = 0"
	return &rewritten{SQL: sql, Shown: sql, Params: w.binder.params, Mode: surfacesv1.RewriteMode_REWRITE_MODE_PARSED}, nil
}

// withoutMissingFilters drops each filter on a column the base query does not
// return, and says so in a notice. Names are compared without regard to case.
func withoutMissingFilters(query *surfacesv1.ViewQuery, columns []string) (*surfacesv1.ViewQuery, []*surfacesv1.Notice) {
	has := map[string]bool{}
	for _, c := range columns {
		has[strings.ToLower(c)] = true
	}
	var kept []*surfacesv1.Filter
	var notices []*surfacesv1.Notice
	said := map[string]bool{}
	for _, f := range query.GetFilters() {
		if has[strings.ToLower(f.GetColumn())] {
			kept = append(kept, f)
			continue
		}
		if !said[f.GetColumn()] {
			said[f.GetColumn()] = true
			notices = append(notices, notice(surfacesv1.NoticeSeverity_NOTICE_SEVERITY_WARNING, "FILTER_COLUMN_MISSING",
				fmt.Sprintf("Not filtered by %s: its rows have no %s column.", f.GetColumn(), f.GetColumn())))
		}
	}
	if len(notices) == 0 {
		return query, nil
	}
	fewer := &surfacesv1.ViewQuery{
		BaseSql: query.GetBaseSql(), Filters: kept, Sorts: query.GetSorts(), Page: query.GetPage(), Columns: query.GetColumns(),
		Parameters: query.GetParameters(), GroupBy: query.GetGroupBy(), Aggregates: query.GetAggregates(), Buckets: query.GetBuckets(),
		Sample: query.GetSample(), Derived: query.GetDerived(),
	}
	return fewer, notices
}

// ---- derived measures: names, numbers, + - * / and parentheses ----

type measureNode struct {
	kind        byte // 'n' number, 'i' name, '-' negate, 'b' binary
	value       float64
	name        string
	op          byte
	left, right *measureNode
}

const (
	measureMaxLength = 400
	measureMaxDepth  = 24
)

type measureToken struct {
	kind byte // 'n', 'i', 'o', '(', ')'
	text string
}

func measureTokens(text string) ([]measureToken, error) {
	var out []measureToken
	i := 0
	for i < len(text) {
		c := text[i]
		switch {
		case c == ' ' || c == '\t' || c == '\n' || c == '\r':
			i++
		case c >= '0' && c <= '9':
			j := i
			for j < len(text) && text[j] >= '0' && text[j] <= '9' {
				j++
			}
			if j+1 < len(text) && text[j] == '.' && text[j+1] >= '0' && text[j+1] <= '9' {
				j++
				for j < len(text) && text[j] >= '0' && text[j] <= '9' {
					j++
				}
			}
			out = append(out, measureToken{'n', text[i:j]})
			i = j
		case c == '_' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z':
			j := i + 1
			for j < len(text) && (text[j] == '_' || text[j] >= 'a' && text[j] <= 'z' || text[j] >= 'A' && text[j] <= 'Z' || text[j] >= '0' && text[j] <= '9') {
				j++
			}
			out = append(out, measureToken{'i', text[i:j]})
			i = j
		case c == '+' || c == '-' || c == '*' || c == '/':
			out = append(out, measureToken{'o', string(c)})
			i++
		case c == '(' || c == ')':
			out = append(out, measureToken{c, string(c)})
			i++
		default:
			return nil, fmt.Errorf("%q cannot be used here. A calculation takes names, numbers, + - * / and parentheses.", string(c))
		}
	}
	return out, nil
}

// parseMeasure reads an expression, refusing anything that is not arithmetic over names and numbers.
func parseMeasure(text string) (*measureNode, error) {
	if strings.TrimSpace(text) == "" {
		return nil, fmt.Errorf("The calculation is empty.")
	}
	if len(text) > measureMaxLength {
		return nil, fmt.Errorf("A calculation can be at most %d characters.", measureMaxLength)
	}
	list, err := measureTokens(text)
	if err != nil {
		return nil, err
	}
	at := 0
	tooSoon := fmt.Errorf("The calculation stops too soon.")
	var sum func(depth int) (*measureNode, error)
	var primary func(depth int) (*measureNode, error)
	primary = func(depth int) (*measureNode, error) {
		if depth > measureMaxDepth {
			return nil, fmt.Errorf("The calculation is nested too deeply.")
		}
		if at >= len(list) {
			return nil, tooSoon
		}
		tok := list[at]
		at++
		switch {
		case tok.kind == 'n':
			value, _ := strconv.ParseFloat(tok.text, 64)
			return &measureNode{kind: 'n', value: value}, nil
		case tok.kind == 'i':
			return &measureNode{kind: 'i', name: tok.text}, nil
		case tok.kind == 'o' && tok.text == "-":
			of, err := primary(depth + 1)
			if err != nil {
				return nil, err
			}
			return &measureNode{kind: '-', left: of}, nil
		case tok.kind == '(':
			inner, err := sum(depth + 1)
			if err != nil {
				return nil, err
			}
			if at >= len(list) {
				return nil, tooSoon
			}
			if list[at].kind != ')' {
				return nil, fmt.Errorf("A closing parenthesis is missing.")
			}
			at++
			return inner, nil
		}
		return nil, fmt.Errorf("%q is not expected here.", tok.text)
	}
	product := func(depth int) (*measureNode, error) {
		left, err := primary(depth)
		if err != nil {
			return nil, err
		}
		for at < len(list) && list[at].kind == 'o' && (list[at].text == "*" || list[at].text == "/") {
			op := list[at].text[0]
			at++
			right, err := primary(depth)
			if err != nil {
				return nil, err
			}
			left = &measureNode{kind: 'b', op: op, left: left, right: right}
		}
		return left, nil
	}
	sum = func(depth int) (*measureNode, error) {
		left, err := product(depth)
		if err != nil {
			return nil, err
		}
		for at < len(list) && list[at].kind == 'o' && (list[at].text == "+" || list[at].text == "-") {
			op := list[at].text[0]
			at++
			right, err := product(depth)
			if err != nil {
				return nil, err
			}
			left = &measureNode{kind: 'b', op: op, left: left, right: right}
		}
		return left, nil
	}
	tree, err := sum(0)
	if err != nil {
		return nil, err
	}
	if at < len(list) {
		return nil, fmt.Errorf("%q is not expected here.", list[at].text)
	}
	return tree, nil
}

// names are the names an expression uses, each once, in the order they appear.
func (n *measureNode) names() []string {
	var found []string
	seen := map[string]bool{}
	var walk func(*measureNode)
	walk = func(node *measureNode) {
		if node == nil {
			return
		}
		if node.kind == 'i' && !seen[node.name] {
			seen[node.name] = true
			found = append(found, node.name)
		}
		walk(node.left)
		walk(node.right)
	}
	walk(n)
	return found
}

func (n *measureNode) write(name func(string) string, divide func(left, right string) string) string {
	switch n.kind {
	case 'n':
		return formatNumber(n.value)
	case 'i':
		return name(n.name)
	case '-':
		return "(-" + n.left.write(name, divide) + ")"
	}
	left := n.left.write(name, divide)
	right := n.right.write(name, divide)
	if n.op == '/' {
		return divide(left, right)
	}
	return "(" + left + " " + string(n.op) + " " + right + ")"
}
