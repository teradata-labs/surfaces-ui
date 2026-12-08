package studio

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/teradata-labs/loom-studio/internal/teradata"
)

// MaxTeradataRows is the most rows brought out of Teradata, or sent into
// it row by row, in one step. More than this is work for Teradata itself:
// a statement that reads the files or the other table where they are.
const MaxTeradataRows = 250_000

// teradataBatch is how many rows travel in one request when rows are sent in.
const teradataBatch = 1000

func (r *Runtime) teradataSession(ctx context.Context, id, name string, write bool) (*Connection, *teradata.Session, error) {
	c, err := r.Connection(id, name)
	if err != nil {
		return nil, nil, err
	}
	if c.Kind != "teradata" {
		return nil, nil, fmt.Errorf("%s is not a Teradata connection", c.Name)
	}
	if write && !c.Write {
		return nil, nil, fmt.Errorf("the connection %s was made to read only. Connect it again so that it can be changed", c.Name)
	}
	client, err := r.Teradata(c)
	if err != nil {
		return nil, nil, err
	}
	session, err := client.Open(ctx)
	if err != nil {
		return nil, nil, err
	}
	return c, session, nil
}

// TeradataRead runs one statement that only reads (SELECT, WITH, HELP,
// SHOW, EXPLAIN) and returns at most limit rows; more is an error.
func (r *Runtime) TeradataRead(ctx context.Context, id, connection, statement string, limit int) (*teradata.Result, error) {
	if err := teradata.ReadOnly(statement); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > MaxTeradataRows {
		limit = MaxTeradataRows
	}
	_, session, err := r.teradataSession(ctx, id, connection, false)
	if err != nil {
		return nil, err
	}
	defer session.Close(context.WithoutCancel(ctx))
	return session.Run(ctx, teradata.Split(statement)[0], nil, limit)
}

// TeradataFetch reads a query's rows out of Teradata into a file in the
// project, whose path it returns for the caller to load and remove, with
// the result's column names in the query's order. A query with no rows
// gives no file: an empty path and the columns.
func (r *Runtime) TeradataFetch(ctx context.Context, id, connection, statement string) (string, []string, error) {
	res, err := r.TeradataRead(ctx, id, connection, statement, MaxTeradataRows)
	if err != nil {
		return "", nil, err
	}
	if len(res.Columns) == 0 {
		return "", nil, errors.New("the statement returned no columns; a fetch needs a SELECT")
	}
	columns := make([]string, len(res.Columns))
	keys := make([][]byte, len(res.Columns))
	for i, col := range res.Columns {
		columns[i] = col.Name
		if keys[i], err = json.Marshal(col.Name); err != nil {
			return "", nil, err
		}
	}
	if len(res.Rows) == 0 {
		return "", columns, nil
	}
	// Written by hand so that the fields keep the query's order, which a map would not.
	var out bytes.Buffer
	out.WriteByte('[')
	for i, row := range res.Rows {
		if i > 0 {
			out.WriteByte(',')
		}
		out.WriteByte('{')
		for j := range columns {
			if j > 0 {
				out.WriteByte(',')
			}
			var value any
			if j < len(row) {
				value = row[j]
			}
			raw, err := json.Marshal(value)
			if err != nil {
				return "", nil, err
			}
			out.Write(keys[j])
			out.WriteByte(':')
			out.Write(raw)
		}
		out.WriteByte('}')
	}
	out.WriteByte(']')
	dir, err := r.Store.Dir(id)
	if err != nil {
		return "", nil, err
	}
	file, err := os.CreateTemp(dir, ".fetched-*.json")
	if err != nil {
		return "", nil, err
	}
	defer file.Close()
	if _, err := file.Write(out.Bytes()); err != nil {
		os.Remove(file.Name())
		return "", nil, err
	}
	return file.Name(), columns, nil
}

// TeradataRun runs a script inside Teradata, one statement after another on
// one session. Each statement is committed as it finishes, so when one
// fails the ones before it stand; the error says how far it got.
func (r *Runtime) TeradataRun(ctx context.Context, id, connection, script string) (string, error) {
	statements := teradata.Split(script)
	if len(statements) == 0 {
		return "", errors.New("there is no statement to run")
	}
	c, session, err := r.teradataSession(ctx, id, connection, true)
	if err != nil {
		return "", err
	}
	defer session.Close(context.WithoutCancel(ctx))
	var changed int64
	for i, statement := range statements {
		res, err := session.Run(ctx, statement, nil, 1)
		if err != nil && !errors.Is(err, teradata.ErrTooManyRows) {
			if i == 0 {
				return "", fmt.Errorf("the first statement failed and nothing was changed in %s: %w", c.Name, err)
			}
			return "", fmt.Errorf("statement %d of %d failed in %s. The %d before it ran and stand: %w", i+1, len(statements), c.Name, i, err)
		}
		if res != nil {
			changed += res.Count
		}
	}
	summary := fmt.Sprintf("Ran %d statements in Teradata (%s).", len(statements), c.Name)
	if len(statements) == 1 {
		summary = fmt.Sprintf("Ran 1 statement in Teradata (%s).", c.Name)
	}
	if changed > 0 {
		summary += fmt.Sprintf(" %d rows changed.", changed)
	}
	return summary, nil
}

// TeradataLoad sends rows into a table that already exists in Teradata,
// with every value bound, never written into a statement. With replace the
// table's rows are deleted first. It is not one transaction: when it fails
// part way, the error says how many rows are in.
func (r *Runtime) TeradataLoad(ctx context.Context, id, connection, table string, columns []string, rows [][]any, replace bool) (int, error) {
	to, err := teradata.Quote(table)
	if err != nil {
		return 0, err
	}
	if len(rows) > MaxTeradataRows {
		return 0, fmt.Errorf("%d rows is more than can be sent to Teradata row by row (%d). Put the file where Teradata can read it and load it with a statement inside Teradata", len(rows), MaxTeradataRows)
	}
	names := make([]string, len(columns))
	for i, col := range columns {
		q, err := teradata.Quote(col)
		if err != nil || strings.Contains(col, ".") {
			return 0, fmt.Errorf("%q cannot be a column name in Teradata; give the column a plain name in the query", col)
		}
		names[i] = q
	}
	c, session, err := r.teradataSession(ctx, id, connection, true)
	if err != nil {
		return 0, err
	}
	defer session.Close(context.WithoutCancel(ctx))
	if replace {
		if _, err := session.Run(ctx, "DELETE FROM "+to, nil, 0); err != nil {
			return 0, fmt.Errorf("the rows of %s in %s could not be removed, so nothing was sent: %w", table, c.Name, err)
		}
	}
	insert := fmt.Sprintf("INSERT INTO %s (%s) VALUES (%s)", to, strings.Join(names, ", "), strings.TrimSuffix(strings.Repeat("?, ", len(names)), ", "))
	sent := 0
	for sent < len(rows) {
		end := min(sent+teradataBatch, len(rows))
		batch := make([][]any, 0, end-sent)
		for _, row := range rows[sent:end] {
			bound := make([]any, len(row))
			for i, v := range row {
				bound[i] = teradataValue(v)
			}
			batch = append(batch, bound)
		}
		if _, err := session.Run(ctx, insert, batch, 0); err != nil {
			return sent, fmt.Errorf("sending stopped after %d of %d rows were written to %s in %s: %w", sent, len(rows), table, c.Name, err)
		}
		sent = end
	}
	return sent, nil
}

// teradataValue turns a value from the project's database into one JSON can carry and Teradata can read.
func teradataValue(v any) any {
	switch t := v.(type) {
	case time.Time:
		if t.Hour() == 0 && t.Minute() == 0 && t.Second() == 0 && t.Nanosecond() == 0 {
			return t.Format("2006-01-02")
		}
		return t.UTC().Format("2006-01-02 15:04:05.000000")
	case bool:
		if t {
			return 1
		}
		return 0
	case []byte:
		return string(t)
	case nil, string, int, int8, int16, int32, int64, uint8, uint16, uint32, uint64, float32, float64, json.Number:
		return v
	}
	return fmt.Sprint(v)
}
