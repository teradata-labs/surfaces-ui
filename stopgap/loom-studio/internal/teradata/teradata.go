// Package teradata talks to Teradata Vantage through Teradata Query Service,
// its REST API. Nothing is installed: no driver, no client library.
//
// Written to Teradata's published description of the service (the Query
// Service OpenAPI specification and the "Send queries using REST API"
// quickstart), in the same way as Surfaces UI's Teradata engine, and tested
// against a stand-in that answers as those documents say. It has not been
// run against a Teradata system.
package teradata

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

// Application is the query band every request carries, so a DBA can see what Studio ran.
const Application = "loom-studio"

// MaxReplyBytes bounds one reply read into memory.
const MaxReplyBytes = 256 << 20

const accept = "application/vnd.com.teradata.rest-v1.0+json"

// Config says where a Teradata system is and who signs in. It holds no secret.
type Config struct {
	// BaseURL is Query Service's address up to but not including /systems,
	// e.g. https://vantage.example.com:1443.
	BaseURL string
	// System is the system's name (alias) in Query Service.
	System string
	// User is the database user. Empty when the secret is a JWT.
	User string
	// Database is made the default database of each session, when given.
	Database string
	// Secret returns the password for User, or a JWT when User is empty.
	Secret func() string
	// HTTP is used instead of the default transport, for tests.
	HTTP http.RoundTripper
}

// Column is one column of a result.
type Column struct {
	Name string `json:"name"`
	Type string `json:"type"`
}

// Result is what one statement answered.
type Result struct {
	// Columns is empty for a statement that returns no rows.
	Columns []Column
	// Rows holds values as JSON gave them; numbers are json.Number so no digit is lost.
	Rows [][]any
	// Count is the number of rows a statement changed, when the service says.
	Count int64
}

// Error is a refusal from the database or the service, safe to show: it never holds the secret.
type Error struct {
	// Code is Teradata's own error number (3807, 2616, …) or the HTTP status.
	Code    string
	Message string
}

func (e *Error) Error() string {
	if e.Code != "" {
		return fmt.Sprintf("Teradata %s: %s", e.Code, e.Message)
	}
	return e.Message
}

// Client reaches one Teradata system.
type Client struct {
	cfg  Config
	root string
	http *http.Client
}

// New checks a configuration and returns a client. It calls nothing.
func New(cfg Config) (*Client, error) {
	u, err := url.Parse(cfg.BaseURL)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return nil, errors.New("give Query Service's address as https://host:port, with no user name, password or query in it")
	}
	if strings.TrimSpace(cfg.System) == "" {
		return nil, errors.New("give the system's name as Query Service knows it")
	}
	if cfg.Database != "" && !name.MatchString(cfg.Database) {
		return nil, fmt.Errorf("%q is not a database name", cfg.Database)
	}
	if cfg.Secret == nil {
		return nil, errors.New("no secret was given")
	}
	c := &Client{cfg: cfg, root: strings.TrimRight(cfg.BaseURL, "/") + "/systems/" + url.PathEscape(cfg.System)}
	c.http = &http.Client{Timeout: 30 * time.Minute, Transport: cfg.HTTP, CheckRedirect: func(*http.Request, []*http.Request) error {
		return errors.New("Query Service sent the request on to another address")
	}}
	return c, nil
}

func (c *Client) authorization() (header string, secrets []string, err error) {
	secret := c.cfg.Secret()
	if secret == "" {
		return "", nil, errors.New("the secret for this Teradata connection is not set where Studio runs")
	}
	if c.cfg.User == "" {
		return "Bearer " + secret, []string{secret}, nil
	}
	encoded := base64.StdEncoding.EncodeToString([]byte(c.cfg.User + ":" + secret))
	return "Basic " + encoded, []string{secret, encoded}, nil
}

func scrub(text string, secrets []string) string {
	for _, s := range secrets {
		if s != "" {
			text = strings.ReplaceAll(text, s, "***")
		}
	}
	return text
}

func (c *Client) send(ctx context.Context, method, path string, body any) (int, []byte, error) {
	header, secrets, err := c.authorization()
	if err != nil {
		return 0, nil, err
	}
	var payload io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return 0, nil, err
		}
		payload = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.root+path, payload)
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", header)
	res, err := c.http.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return 0, nil, ctx.Err()
		}
		// The error's own text can carry the address and what was sent; say only what happened.
		return 0, nil, &Error{Message: "Teradata Query Service could not be reached. Check its address and that it is running."}
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, MaxReplyBytes+1))
	if err != nil {
		return 0, nil, &Error{Message: "the reply from Teradata Query Service was cut short"}
	}
	if len(raw) > MaxReplyBytes {
		return 0, nil, &Error{Message: fmt.Sprintf("the reply is larger than %d MB; ask for fewer rows, or do the work inside Teradata", MaxReplyBytes>>20)}
	}
	return res.StatusCode, []byte(scrub(string(raw), secrets)), nil
}

func failure(status int, raw []byte) error {
	if status == http.StatusUnauthorized {
		return &Error{Code: "401", Message: "Teradata refused the sign-in. Check the user and the secret."}
	}
	var parsed struct {
		Error   any    `json:"error"`
		Message string `json:"message"`
	}
	_ = json.Unmarshal(raw, &parsed)
	message := parsed.Message
	if message == "" {
		message = strings.TrimSpace(string(raw))
		if len(message) > 500 {
			message = message[:500]
		}
	}
	code := strings.TrimSpace(fmt.Sprint(parsed.Error))
	if parsed.Error == nil || !digits.MatchString(code) {
		code = fmt.Sprint(status)
	}
	if message == "" {
		message = "Query Service answered " + code
	}
	return &Error{Code: code, Message: message}
}

var digits = regexp.MustCompile(`^\d+$`)

// Session is one Query Service session: statements run on it one after
// another, so a volatile table or a default database set by one is there
// for the next. Each statement is committed as it finishes.
type Session struct {
	c  *Client
	id json.Number
}

// Open starts a session, in UTC, with Studio's query band and the configured default database.
func (c *Client) Open(ctx context.Context) (*Session, error) {
	status, raw, err := c.send(ctx, http.MethodPost, "/sessions", map[string]any{"auto_commit": true})
	if err != nil {
		return nil, err
	}
	if status < 200 || status >= 300 {
		return nil, failure(status, raw)
	}
	var created struct {
		SessionID json.Number `json:"sessionId"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := dec.Decode(&created); err != nil || created.SessionID == "" {
		return nil, &Error{Message: "Teradata Query Service did not say which session it opened"}
	}
	s := &Session{c: c, id: created.SessionID}
	setup := []string{"SET TIME ZONE 'GMT'", "SET QUERY_BAND = 'ApplicationName=" + Application + ";' FOR SESSION"}
	if c.cfg.Database != "" {
		setup = append(setup, `DATABASE "`+c.cfg.Database+`"`)
	}
	for _, statement := range setup {
		if _, err := s.Run(ctx, statement, nil, 0); err != nil {
			s.Close(context.WithoutCancel(ctx))
			return nil, err
		}
	}
	return s, nil
}

// Close ends the session. A failure to close is not worth stopping for: the service ends idle sessions itself.
func (s *Session) Close(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	_, _, _ = s.c.send(ctx, http.MethodDelete, "/sessions/"+s.id.String(), nil)
}

// ErrTooManyRows is returned when a statement has more rows than were asked for: never a silently short result.
var ErrTooManyRows = errors.New("the query returns more rows than can be brought out of Teradata at once; narrow it, or do the work inside Teradata")

// Run sends one statement. Values for its ? placeholders travel beside it,
// one list for each time it is to run, never written into the statement.
// limit is the most rows to bring back; 0 for a statement that returns none.
func (s *Session) Run(ctx context.Context, statement string, params [][]any, limit int) (*Result, error) {
	body := map[string]any{"query": statement, "format": "ARRAY", "include_columns": true, "include_column_types": true, "date_format": "ISO_8601", "session": s.id}
	if limit > 0 {
		body["row_limit"] = limit
	}
	if len(params) > 0 {
		body["params"] = params
	}
	status, raw, err := s.c.send(ctx, http.MethodPost, "/queries", body)
	if err != nil {
		return nil, err
	}
	if status < 200 || status >= 300 {
		return nil, failure(status, raw)
	}
	var reply struct {
		Results []struct {
			ResultSet        bool        `json:"resultSet"`
			Columns          []Column    `json:"columns"`
			Data             [][]any     `json:"data"`
			RowCount         json.Number `json:"rowCount"`
			RowLimitExceeded bool        `json:"rowLimitExceeded"`
		} `json:"results"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := dec.Decode(&reply); err != nil {
		return nil, &Error{Message: "Teradata Query Service did not answer in the form expected"}
	}
	out := &Result{}
	for _, r := range reply.Results {
		if n, err := r.RowCount.Int64(); err == nil {
			out.Count += n
		}
		if !r.ResultSet {
			continue
		}
		if r.RowLimitExceeded {
			return nil, ErrTooManyRows
		}
		out.Columns, out.Rows = r.Columns, r.Data
	}
	return out, nil
}

var name = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_$#]{0,127}$`)

// Quote writes a table name, with or without its database, as Teradata reads it: "db"."table".
func Quote(table string) (string, error) {
	parts := strings.Split(table, ".")
	if len(parts) > 2 {
		return "", fmt.Errorf("%q is not a table name: write it as table or database.table", table)
	}
	for i, p := range parts {
		if !name.MatchString(p) {
			return "", fmt.Errorf("%q is not a table name: write it as table or database.table", table)
		}
		parts[i] = `"` + p + `"`
	}
	return strings.Join(parts, "."), nil
}

// Split cuts a script into statements at each ; that is outside a string,
// a quoted name and a comment. Empty statements are dropped.
func Split(script string) []string {
	var out []string
	var b strings.Builder
	flush := func() {
		if s := strings.TrimSpace(b.String()); s != "" {
			out = append(out, s)
		}
		b.Reset()
	}
	for i := 0; i < len(script); i++ {
		ch := script[i]
		switch {
		case ch == '\'' || ch == '"':
			// To the closing quote; a doubled quote inside is the quote itself.
			j := i + 1
			for j < len(script) {
				if script[j] == ch {
					if j+1 < len(script) && script[j+1] == ch {
						j += 2
						continue
					}
					break
				}
				j++
			}
			if j >= len(script) {
				j = len(script) - 1
			}
			b.WriteString(script[i : j+1])
			i = j
		case ch == '-' && i+1 < len(script) && script[i+1] == '-':
			j := strings.IndexByte(script[i:], '\n')
			if j < 0 {
				i = len(script)
			} else {
				b.WriteByte('\n')
				i += j
			}
		case ch == '/' && i+1 < len(script) && script[i+1] == '*':
			j := strings.Index(script[i+2:], "*/")
			if j < 0 {
				i = len(script)
			} else {
				b.WriteByte(' ')
				i += j + 3
			}
		case ch == ';':
			flush()
		default:
			b.WriteByte(ch)
		}
	}
	flush()
	return out
}

var (
	reads    = regexp.MustCompile(`(?i)^\s*(select|sel|with|help|show|explain)\b`)
	writesIn = regexp.MustCompile(`(?i)\b(write_nos|script|outputtable|out\s+(permanent|volatile)?\s*table)\b`)
)

// ReadOnly says why a statement may not be run as a read, or nil. Teradata
// has no read-only session, so this is a check on the text, and the database
// user's own rights are the real limit: give a user that only reads SELECT
// rights only. A statement must begin with SELECT, WITH, HELP, SHOW or
// EXPLAIN, be one statement, and call nothing that writes from inside a
// query (WRITE_NOS, SCRIPT, a function's output table).
func ReadOnly(statement string) error {
	parts := Split(statement)
	if len(parts) != 1 {
		return errors.New("give one statement")
	}
	if !reads.MatchString(parts[0]) {
		return errors.New("only SELECT, WITH, HELP, SHOW and EXPLAIN can be run here. A statement that changes Teradata goes in a workflow step, where a person approves it")
	}
	if m := writesIn.FindString(stripQuoted(parts[0])); m != "" {
		return fmt.Errorf("this query uses %s, which writes. Put it in a workflow step, where a person approves it", strings.ToUpper(strings.Join(strings.Fields(m), " ")))
	}
	return nil
}

// stripQuoted blanks strings and quoted names, so a word inside one is not taken for SQL.
func stripQuoted(statement string) string {
	var b strings.Builder
	for i := 0; i < len(statement); i++ {
		ch := statement[i]
		if ch != '\'' && ch != '"' {
			b.WriteByte(ch)
			continue
		}
		j := i + 1
		for j < len(statement) && statement[j] != ch {
			j++
		}
		b.WriteByte(' ')
		i = j
	}
	return b.String()
}
