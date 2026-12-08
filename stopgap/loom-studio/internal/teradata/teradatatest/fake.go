// Package teradatatest is a stand-in for Teradata Query Service that
// answers as Teradata's published description of it says, for tests. It is
// not Teradata: it runs no SQL.
package teradatatest

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

// Request is one statement the stand-in was sent.
type Request struct {
	Session string
	Query   string
	Params  [][]any
	Limit   int
}

// Answer is what the stand-in says to a statement.
type Answer struct {
	Columns []string
	// Types names each column's type; VARCHAR when left out.
	Types []string
	Rows  [][]any
	Count int
	// Error, when set, is Teradata's error number; the statement fails with status 420.
	Error   string
	Message string
}

// Fake is the stand-in.
type Fake struct {
	URL string
	// Answer decides what a statement gets; nil answers every statement with nothing.
	Answer func(Request) Answer

	mu       sync.Mutex
	requests []Request
	opened   int
	closed   int
}

// New starts a stand-in for the system "prod" that lets in user with password.
func New(t *testing.T, user, password string) *Fake {
	t.Helper()
	f := &Fake{}
	want := "Basic " + base64.StdEncoding.EncodeToString([]byte(user+":"+password))
	mux := http.NewServeMux()
	guard := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != want {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			h(w, r)
		}
	}
	mux.HandleFunc("POST /systems/prod/sessions", guard(func(w http.ResponseWriter, _ *http.Request) {
		f.mu.Lock()
		f.opened++
		id := 1000 + f.opened
		f.mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]any{"sessionId": id})
	}))
	mux.HandleFunc("DELETE /systems/prod/sessions/{id}", guard(func(http.ResponseWriter, *http.Request) {
		f.mu.Lock()
		f.closed++
		f.mu.Unlock()
	}))
	mux.HandleFunc("POST /systems/prod/queries", guard(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Query   string      `json:"query"`
			Params  [][]any     `json:"params"`
			Session json.Number `json:"session"`
			Limit   int         `json:"row_limit"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		req := Request{Session: body.Session.String(), Query: body.Query, Params: body.Params, Limit: body.Limit}
		setup := strings.HasPrefix(body.Query, "SET ") || strings.HasPrefix(body.Query, "DATABASE ")
		var a Answer
		if !setup {
			f.mu.Lock()
			f.requests = append(f.requests, req)
			f.mu.Unlock()
			if f.Answer != nil {
				a = f.Answer(req)
			}
		}
		if a.Error != "" {
			w.WriteHeader(420)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": a.Error, "message": a.Message})
			return
		}
		result := map[string]any{"resultSet": len(a.Columns) > 0, "rowCount": a.Count}
		if len(a.Columns) > 0 {
			columns := make([]map[string]string, len(a.Columns))
			for i, c := range a.Columns {
				columns[i] = map[string]string{"name": c, "type": "VARCHAR"}
				if i < len(a.Types) {
					columns[i]["type"] = a.Types[i]
				}
			}
			rows := a.Rows
			if body.Limit > 0 && len(rows) > body.Limit {
				rows, result["rowLimitExceeded"] = rows[:body.Limit], true
			}
			if rows == nil {
				rows = [][]any{}
			}
			result["columns"], result["data"] = columns, rows
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"results": []any{result}})
	}))
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	f.URL = server.URL
	return f
}

// Requests returns the statements sent so far, without the session's own setup.
func (f *Fake) Requests() []Request {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]Request(nil), f.requests...)
}

// Sessions says how many sessions were opened and closed.
func (f *Fake) Sessions() (opened, closed int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.opened, f.closed
}
