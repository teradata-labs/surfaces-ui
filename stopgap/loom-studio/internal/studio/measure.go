package studio

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"

	"github.com/teradata-labs/loom-studio/internal/teradata"
)

// profileBatch is how many columns are measured by one statement.
const profileBatch = 15

type columnKind int

const (
	kindOther columnKind = iota
	kindNumber
	kindTime
	kindText
)

var (
	numberType = regexp.MustCompile(`(?i)INT|DECIMAL|NUMERIC|NUMBER|FLOAT|REAL|DOUBLE`)
	timeType   = regexp.MustCompile(`(?i)DATE|TIME`)
	textType   = regexp.MustCompile(`(?i)CHAR|TEXT|STRING`)
)

// kindOfType sorts a column's type, as its engine names it, into what can be measured of it.
func kindOfType(name string) columnKind {
	switch {
	case strings.Contains(strings.ToUpper(name), "INTERVAL"):
		return kindOther
	case textType.MatchString(name):
		return kindText
	case timeType.MatchString(name):
		return kindTime
	case numberType.MatchString(name):
		return kindNumber
	}
	return kindOther
}

func quoteName(name string) string { return `"` + strings.ReplaceAll(name, `"`, `""`) + `"` }

// profileStatement measures some columns of a table in one pass. The same
// text is read by Teradata and by the project's own database. Only counts,
// the ends of numbers and dates, and the lengths of text are asked for:
// never a value of a text column.
func profileStatement(table string, columns []Column) (string, []int) {
	parts := []string{"CAST(COUNT(*) AS BIGINT)"}
	widths := make([]int, len(columns))
	for i, c := range columns {
		q := quoteName(c.Name)
		exprs := []string{"CAST(COUNT(" + q + ") AS BIGINT)"}
		switch kindOfType(c.Type) {
		case kindNumber, kindTime:
			exprs = append(exprs, "CAST(COUNT(DISTINCT "+q+") AS BIGINT)", "CAST(MIN("+q+") AS VARCHAR(64))", "CAST(MAX("+q+") AS VARCHAR(64))")
		case kindText:
			exprs = append(exprs, "CAST(COUNT(DISTINCT "+q+") AS BIGINT)", "MIN(CHARACTER_LENGTH("+q+"))", "MAX(CHARACTER_LENGTH("+q+"))")
		}
		widths[i] = len(exprs)
		parts = append(parts, exprs...)
	}
	return "SELECT " + strings.Join(parts, ", ") + " FROM " + table, widths
}

func whole(v any) (int64, bool) {
	switch t := v.(type) {
	case nil:
		return 0, false
	case int64:
		return t, true
	case int32:
		return int64(t), true
	case int:
		return int64(t), true
	case float64:
		return int64(t), true
	case json.Number:
		if n, err := t.Int64(); err == nil {
			return n, true
		}
		if f, err := t.Float64(); err == nil {
			return int64(f), true
		}
	case string:
		if n, err := strconv.ParseInt(strings.TrimSpace(t), 10, 64); err == nil {
			return n, true
		}
	}
	if n, err := strconv.ParseInt(strings.TrimSpace(fmt.Sprint(v)), 10, 64); err == nil {
		return n, true
	}
	return 0, false
}

func text(v any) any {
	if v == nil {
		return nil
	}
	return strings.TrimSpace(fmt.Sprint(v))
}

// Profile measures every column of a table where the table is (a Teradata
// connection, or the project's own database when connection is empty) and
// writes one row for each column to the project's table into.
func (r *Runtime) Profile(ctx context.Context, id, connection, table, into string) (string, error) {
	p, err := r.Project(id)
	if err != nil {
		return "", err
	}
	var columns []Column
	var one func(statement string) ([]any, error)
	var from, where string
	if connection == "" {
		if !connectionName.MatchString(table) {
			return "", fmt.Errorf("%q is not a table of the project", table)
		}
		described, err := p.DB.Describe(ctx, table)
		if err != nil {
			return "", err
		}
		columns, from, where = described.Columns, quoteName(table), "the project"
		one = func(statement string) ([]any, error) {
			_, rows, _, err := p.DB.Select(ctx, statement, 1)
			if err != nil {
				return nil, err
			}
			if len(rows) == 0 {
				return nil, errors.New("the table could not be measured")
			}
			return rows[0], nil
		}
	} else {
		if from, err = teradata.Quote(table); err != nil {
			return "", err
		}
		c, session, err := r.teradataSession(ctx, id, connection, false)
		if err != nil {
			return "", err
		}
		defer session.Close(context.WithoutCancel(ctx))
		where = "Teradata (" + c.Name + ")"
		shape, err := session.Run(ctx, "SELECT * FROM "+from+" WHERE 1 = 0", nil, 1)
		if err != nil {
			return "", err
		}
		for _, col := range shape.Columns {
			columns = append(columns, Column{Name: col.Name, Type: col.Type})
		}
		one = func(statement string) ([]any, error) {
			res, err := session.Run(ctx, statement, nil, 1)
			if err != nil {
				return nil, err
			}
			if len(res.Rows) == 0 {
				return nil, errors.New("the table could not be measured")
			}
			return res.Rows[0], nil
		}
	}
	if len(columns) == 0 {
		return "", fmt.Errorf("%s has no columns that can be seen", table)
	}

	const insert = `INSERT INTO %s (column_name, column_type, row_count, null_count, null_pct, distinct_count, min_value, max_value, min_length, max_length) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	target := quoteName(into)
	var writes []Statement
	var total int64
	for start := 0; start < len(columns); start += profileBatch {
		batch := columns[start:min(start+profileBatch, len(columns))]
		statement, widths := profileStatement(from, batch)
		row, err := one(statement)
		if err != nil {
			return "", err
		}
		total, _ = whole(row[0])
		at := 1
		for i, c := range batch {
			if at+widths[i] > len(row) {
				return "", errors.New("the measures came back in a form that was not expected")
			}
			got := row[at : at+widths[i]]
			at += widths[i]
			filled, _ := whole(got[0])
			nulls := total - filled
			var pct any
			if total > 0 {
				pct = float64(nulls) * 100 / float64(total)
			}
			args := []any{c.Name, c.Type, total, nulls, pct, nil, nil, nil, nil, nil}
			switch kindOfType(c.Type) {
			case kindNumber, kindTime:
				if n, ok := whole(got[1]); ok {
					args[5] = n
				}
				args[6], args[7] = text(got[2]), text(got[3])
			case kindText:
				if n, ok := whole(got[1]); ok {
					args[5] = n
				}
				if n, ok := whole(got[2]); ok {
					args[8] = n
				}
				if n, ok := whole(got[3]); ok {
					args[9] = n
				}
			}
			writes = append(writes, Statement{SQL: fmt.Sprintf(insert, target), Args: args})
		}
	}
	prepare := fmt.Sprintf(`CREATE TABLE IF NOT EXISTS %s (column_name VARCHAR, column_type VARCHAR, row_count BIGINT, null_count BIGINT, null_pct DOUBLE, distinct_count BIGINT, min_value VARCHAR, max_value VARCHAR, min_length BIGINT, max_length BIGINT); DELETE FROM %s`, target, target)
	if _, err := p.DB.Change(ctx, prepare); err != nil {
		return "", err
	}
	if _, err := p.DB.Exec(ctx, writes); err != nil {
		return "", err
	}
	summary := fmt.Sprintf("Measured %d columns of %s in %s, which has %d rows, into %s.", len(columns), table, where, total, into)
	r.DataChanged(p, summary)
	return summary, nil
}

// Side is one of the two results a comparison sets side by side.
type Side struct {
	Connection, SQL, Label string
}

// bring puts the rows of one side into a table of the project, made anew.
func (r *Runtime) bring(ctx context.Context, id string, p *Open, side Side, table string) error {
	if _, err := p.DB.Change(ctx, "DROP TABLE IF EXISTS "+quoteName(table)); err != nil {
		return err
	}
	query := strings.TrimRight(strings.TrimSpace(side.SQL), "; \n\t")
	if side.Connection == "" {
		_, err := p.DB.Change(ctx, "CREATE TABLE "+quoteName(table)+" AS SELECT * FROM ("+query+") AS side")
		return err
	}
	path, columns, err := r.TeradataFetch(ctx, id, side.Connection, query)
	if err != nil {
		return err
	}
	if path == "" {
		defs := make([]string, len(columns))
		for i, c := range columns {
			defs[i] = quoteName(c) + " VARCHAR"
		}
		_, err := p.DB.Change(ctx, "CREATE TABLE "+quoteName(table)+" ("+strings.Join(defs, ", ")+")")
		return err
	}
	defer os.Remove(path)
	_, err = p.DB.ImportFile(ctx, path, table)
	return err
}

func literal(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }

// Compare runs two queries that should agree and writes where they do not
// to the project's table into: a key only one side has, and a column whose
// values differ. Numbers within tolerance of each other count as the same.
func (r *Runtime) Compare(ctx context.Context, id string, left, right Side, keys []string, into string, tolerance float64) (string, error) {
	p, err := r.Project(id)
	if err != nil {
		return "", err
	}
	if left.Label == "" {
		left.Label = "the first"
	}
	if right.Label == "" {
		right.Label = "the second"
	}
	if tolerance < 0 {
		return "", errors.New("the tolerance cannot be below zero")
	}
	l, rt := into+"__left", into+"__right"
	defer func() {
		_, _ = p.DB.Change(context.WithoutCancel(ctx), "DROP TABLE IF EXISTS "+quoteName(l)+"; DROP TABLE IF EXISTS "+quoteName(rt))
	}()
	if err := r.bring(ctx, id, p, left, l); err != nil {
		return "", fmt.Errorf("%s: %w", left.Label, err)
	}
	if err := r.bring(ctx, id, p, right, rt); err != nil {
		return "", fmt.Errorf("%s: %w", right.Label, err)
	}
	names := func(table string) (map[string]string, []string, error) {
		described, err := p.DB.Describe(ctx, table)
		if err != nil {
			return nil, nil, err
		}
		byLower, order := map[string]string{}, []string{}
		for _, c := range described.Columns {
			byLower[strings.ToLower(c.Name)] = c.Name
			order = append(order, c.Name)
		}
		return byLower, order, nil
	}
	leftCols, leftOrder, err := names(l)
	if err != nil {
		return "", err
	}
	rightCols, _, err := names(rt)
	if err != nil {
		return "", err
	}
	isKey := map[string]bool{}
	var on, leftKeys, rightKeys []string
	for _, k := range keys {
		lower := strings.ToLower(k)
		lc, rc := leftCols[lower], rightCols[lower]
		if lc == "" || rc == "" {
			return "", fmt.Errorf("both queries must return the key column %q", k)
		}
		isKey[lower] = true
		on = append(on, fmt.Sprintf("CAST(l.%s AS VARCHAR) IS NOT DISTINCT FROM CAST(r.%s AS VARCHAR)", quoteName(lc), quoteName(rc)))
		leftKeys = append(leftKeys, fmt.Sprintf("CAST(l.%s AS VARCHAR) AS %s", quoteName(lc), quoteName(k)))
		rightKeys = append(rightKeys, fmt.Sprintf("CAST(r.%s AS VARCHAR) AS %s", quoteName(rc), quoteName(k)))
	}
	if len(on) == 0 {
		return "", errors.New("name at least one key column")
	}
	join := strings.Join(on, " AND ")
	selects := []string{
		fmt.Sprintf("SELECT %s, CAST(NULL AS VARCHAR) AS column_name, CAST(NULL AS VARCHAR) AS left_value, CAST(NULL AS VARCHAR) AS right_value, %s AS difference FROM %s l WHERE NOT EXISTS (SELECT 1 FROM %s r WHERE %s)",
			strings.Join(leftKeys, ", "), literal("only in "+left.Label), quoteName(l), quoteName(rt), join),
		fmt.Sprintf("SELECT %s, CAST(NULL AS VARCHAR), CAST(NULL AS VARCHAR), CAST(NULL AS VARCHAR), %s FROM %s r WHERE NOT EXISTS (SELECT 1 FROM %s l WHERE %s)",
			strings.Join(rightKeys, ", "), literal("only in "+right.Label), quoteName(rt), quoteName(l), join),
	}
	var compared, unmatched []string
	for _, name := range leftOrder {
		lower := strings.ToLower(name)
		if isKey[lower] {
			continue
		}
		rc := rightCols[lower]
		if rc == "" {
			unmatched = append(unmatched, name)
			continue
		}
		compared = append(compared, name)
		lv, rv := "l."+quoteName(name), "r."+quoteName(rc)
		differs := fmt.Sprintf("CASE WHEN TRY_CAST(%[1]s AS DOUBLE) IS NOT NULL AND TRY_CAST(%[2]s AS DOUBLE) IS NOT NULL THEN abs(TRY_CAST(%[1]s AS DOUBLE) - TRY_CAST(%[2]s AS DOUBLE)) > %[3]s ELSE CAST(%[1]s AS VARCHAR) IS DISTINCT FROM CAST(%[2]s AS VARCHAR) END",
			lv, rv, strconv.FormatFloat(tolerance, 'g', -1, 64))
		selects = append(selects, fmt.Sprintf("SELECT %s, %s, CAST(%s AS VARCHAR), CAST(%s AS VARCHAR), 'values differ' FROM %s l JOIN %s r ON %s WHERE %s",
			strings.Join(leftKeys, ", "), literal(name), lv, rv, quoteName(l), quoteName(rt), join, differs))
	}
	if _, err := p.DB.Change(ctx, "CREATE OR REPLACE TABLE "+quoteName(into)+" AS "+strings.Join(selects, "\nUNION ALL\n")); err != nil {
		return "", err
	}
	_, counted, _, err := p.DB.Select(ctx, fmt.Sprintf(
		"SELECT (SELECT count(*) FROM %s), (SELECT count(*) FROM %s), count(*) FILTER (WHERE difference = 'values differ'), count(*) FILTER (WHERE difference = %s), count(*) FILTER (WHERE difference = %s) FROM %s",
		quoteName(l), quoteName(rt), literal("only in "+left.Label), literal("only in "+right.Label), quoteName(into)), 1)
	if err != nil {
		return "", err
	}
	n := func(i int) int64 { v, _ := whole(counted[0][i]); return v }
	var summary string
	if n(2)+n(3)+n(4) == 0 {
		summary = fmt.Sprintf("%s and %s agree: %d rows on each side, %d columns compared.", left.Label, right.Label, n(0), len(compared))
	} else {
		summary = fmt.Sprintf("%s (%d rows) and %s (%d rows) do not agree: %d values differ, %d rows are only in %s, %d only in %s. They are in %s.",
			left.Label, n(0), right.Label, n(1), n(2), n(3), left.Label, n(4), right.Label, into)
	}
	summary = strings.ToUpper(summary[:1]) + summary[1:]
	if len(unmatched) > 0 {
		summary += fmt.Sprintf(" Not compared, because only %s has them: %s.", left.Label, strings.Join(unmatched, ", "))
	}
	r.DataChanged(p, summary)
	return summary, nil
}
