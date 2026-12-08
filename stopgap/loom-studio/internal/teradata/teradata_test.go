package teradata_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/teradata-labs/loom-studio/internal/teradata"
	"github.com/teradata-labs/loom-studio/internal/teradata/teradatatest"
)

func client(t *testing.T, f *teradatatest.Fake, password string) *teradata.Client {
	t.Helper()
	c, err := teradata.New(teradata.Config{BaseURL: f.URL, System: "prod", User: "fde", Database: "sales", Secret: func() string { return password }})
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestAStatementRunsOnASessionWithItsValuesBesideIt(t *testing.T) {
	f := teradatatest.New(t, "fde", "pw-123")
	f.Answer = func(r teradatatest.Request) teradatatest.Answer {
		return teradatatest.Answer{Columns: []string{"n"}, Rows: [][]any{{12345678901234567890.0}}}
	}
	s, err := client(t, f, "pw-123").Open(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	res, err := s.Run(context.Background(), "SELECT n FROM t WHERE id = ?", [][]any{{7}}, 10)
	if err != nil {
		t.Fatal(err)
	}
	s.Close(context.Background())
	got := f.Requests()
	if len(got) != 1 || got[0].Query != "SELECT n FROM t WHERE id = ?" || len(got[0].Params) != 1 || got[0].Session == "" {
		t.Fatalf("sent %+v", got)
	}
	if len(res.Rows) != 1 || res.Columns[0].Name != "n" {
		t.Fatalf("got %+v", res)
	}
	if opened, closed := f.Sessions(); opened != 1 || closed != 1 {
		t.Fatalf("opened %d sessions and closed %d", opened, closed)
	}
}

func TestMoreRowsThanAskedForIsAnErrorNotAShortResult(t *testing.T) {
	f := teradatatest.New(t, "fde", "pw-123")
	f.Answer = func(teradatatest.Request) teradatatest.Answer {
		return teradatatest.Answer{Columns: []string{"n"}, Rows: [][]any{{1}, {2}, {3}}}
	}
	s, err := client(t, f, "pw-123").Open(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Run(context.Background(), "SELECT n FROM t", nil, 2); !errors.Is(err, teradata.ErrTooManyRows) {
		t.Fatalf("got %v", err)
	}
}

func TestAnErrorCarriesTeradatasNumberAndNeverThePassword(t *testing.T) {
	f := teradatatest.New(t, "fde", "pw-123")
	f.Answer = func(teradatatest.Request) teradatatest.Answer {
		return teradatatest.Answer{Error: "3807", Message: "Object 'sales.nope' does not exist. (pw-123)"}
	}
	s, err := client(t, f, "pw-123").Open(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.Run(context.Background(), "SELECT * FROM nope", nil, 1)
	var te *teradata.Error
	if !errors.As(err, &te) || te.Code != "3807" {
		t.Fatalf("got %v", err)
	}
	if strings.Contains(err.Error(), "pw-123") {
		t.Fatalf("the password is in the error: %v", err)
	}
	if _, err := client(t, f, "wrong").Open(context.Background()); err == nil || strings.Contains(err.Error(), "wrong") || !strings.Contains(err.Error(), "refused the sign-in") {
		t.Fatalf("a wrong password gave %v", err)
	}
}

func TestAScriptIsCutAtSemicolonsOutsideStringsNamesAndComments(t *testing.T) {
	got := teradata.Split("CREATE TABLE a (x INT); -- not; here\nINSERT INTO a VALUES ('a;b'); /* nor; here */ SELECT \"odd;name\" FROM a;;")
	want := []string{"CREATE TABLE a (x INT)", "INSERT INTO a VALUES ('a;b')", "SELECT \"odd;name\" FROM a"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %q", got)
	}
}

func TestOnlyStatementsThatReadPassAsReads(t *testing.T) {
	for statement, ok := range map[string]bool{
		"SELECT TOP 10 * FROM sales.orders":                                         true,
		"WITH t AS (SELECT 1 AS x) SELECT * FROM t":                                 true,
		"HELP TABLE sales.orders":                                                   true,
		"SHOW TABLE sales.orders":                                                   true,
		"SELECT 'drop table x; write_nos' AS note":                                  true,
		"DELETE FROM sales.orders":                                                  false,
		"SELECT 1; DROP TABLE sales.orders":                                         false,
		"SELECT * FROM WRITE_NOS (ON (SELECT * FROM t) USING LOCATION('/s3/x')) d":  false,
		"SELECT * FROM TD_KMeans (ON t AS InputTable OUT TABLE ModelTable(m)) AS d": false,
		"SELECT * FROM SCRIPT (ON t SCRIPT_COMMAND('cat')) AS d":                    false,
	} {
		if err := teradata.ReadOnly(statement); (err == nil) != ok {
			t.Errorf("%s: %v", statement, err)
		}
	}
}

func TestATableNameIsQuotedOrRefused(t *testing.T) {
	if got, err := teradata.Quote("sales.orders"); err != nil || got != `"sales"."orders"` {
		t.Fatalf("got %q, %v", got, err)
	}
	for _, bad := range []string{"", "a.b.c", `orders"; DROP TABLE x`, "has space"} {
		if _, err := teradata.Quote(bad); err == nil {
			t.Errorf("%q was taken as a table name", bad)
		}
	}
}
