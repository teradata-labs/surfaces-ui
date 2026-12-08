package services_test

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/services"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

const goMain = `package main

import (
	"encoding/json"
	"net/http"
	"os"
)

func main() {
	http.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {})
	http.HandleFunc("/run", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Rows []map[string]any ` + "`json:\"rows\"`" + `
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			http.Error(w, "not JSON", http.StatusBadRequest)
			return
		}
		for _, row := range in.Rows {
			row["doubled"] = row["n"].(float64) * 2
		}
		json.NewEncoder(w).Encode(map[string]any{"rows": in.Rows, "message": os.Getenv("GREETING") + "|" + os.Getenv("STUDIO_SECRET")})
	})
	http.HandleFunc("/fail", func(w http.ResponseWriter, r *http.Request) { http.Error(w, "no good", http.StatusTeapot) })
	http.ListenAndServe("127.0.0.1:"+os.Getenv("PORT"), nil)
}
`

const pyMain = `import json, os
from http.server import BaseHTTPRequestHandler, HTTPServer

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        self.send_response(200 if self.path == "/health" else 404); self.end_headers()
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        out = json.dumps({"rows": [{"name": r["name"].upper()} for r in body["rows"]]}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(out)

print("listening", flush=True)
HTTPServer(("127.0.0.1", int(os.environ["PORT"])), H).serve_forever()
`

func rig(t *testing.T) (*services.Supervisor, *studio.Runtime, string) {
	t.Helper()
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rt := studio.NewRuntime(store, func(string) (studio.Database, error) { return nil, nil })
	m, err := store.Create("Scores", "")
	if err != nil {
		t.Fatal(err)
	}
	s := services.New(rt)
	t.Cleanup(s.Close)
	return s, rt, m.ID
}

func person(ctx context.Context) context.Context { return studio.WithActor(ctx, "Dana") }

func TestAGoServiceRunsOnlyOnceAPersonApprovedIt(t *testing.T) {
	if _, err := exec.LookPath("go"); err != nil {
		t.Skip("no go on this machine")
	}
	s, rt, id := rig(t)
	ctx := context.Background()
	t.Setenv("GREETING", "hello")
	t.Setenv("STUDIO_SECRET", "must not reach the service")
	def := services.Definition{Name: "double", Language: "go", Description: "Doubles n.", Env: []string{"GREETING"}}
	files := []services.File{{Path: "main.go", Text: goMain}, {Path: "go.mod", Text: "module double\n\ngo 1.22\n"}}
	info, err := s.Write(studio.WithActor(ctx, "agent"), id, def, files)
	if err != nil {
		t.Fatal(err)
	}
	body := map[string]any{"rows": []map[string]any{{"n": 4}}}
	if _, err := s.Call(ctx, id, "double", "", body); err == nil || !strings.Contains(err.Error(), "waits for a person") {
		t.Fatalf("code nobody approved ran: %v", err)
	}
	if _, err := s.Approve(person(ctx), id, "double", "sha256:something-else"); err == nil {
		t.Fatal("approved with the digest of other code")
	}
	if _, err := s.Approve(person(ctx), id, "double", info.Digest); err != nil {
		t.Fatal(err)
	}
	raw, err := s.Call(ctx, id, "double", "/run", body)
	if err != nil {
		t.Fatalf("%v\n%s", err, strings.Join(s.Log(id, "double"), "\n"))
	}
	var answer struct {
		Rows    []map[string]any `json:"rows"`
		Message string           `json:"message"`
	}
	if err := json.Unmarshal(raw, &answer); err != nil {
		t.Fatal(err)
	}
	if answer.Rows[0]["doubled"] != 8.0 {
		t.Errorf("answer %s", raw)
	}
	// It is given the variable it declared and nothing else of Studio's.
	if answer.Message != "hello|" {
		t.Errorf("environment reached the service: %q", answer.Message)
	}
	if _, err := s.Call(ctx, id, "double", "/fail", body); err == nil || !strings.Contains(err.Error(), "418") || !strings.Contains(err.Error(), "no good") {
		t.Errorf("a failure: %v", err)
	}
	list, err := s.List(id)
	if err != nil || len(list) != 1 || !list[0].GetRunning() || !list[0].GetApproved() || list[0].GetApprovedBy() != "Dana" || len(list[0].GetFiles()) != 2 {
		t.Fatalf("%v %v", list, err)
	}
	// Building changed no file a person approved.
	dir, _ := rt.Store.Dir(id)
	if again, _ := services.Read(dir, "double"); again.Digest != info.Digest || !again.Approved {
		t.Errorf("the build changed the code: %v", again.Files)
	}

	// Changed code is stopped and waits again.
	files[0].Text = strings.Replace(goMain, "* 2", "* 3", 1)
	if _, err := s.Write(studio.WithActor(ctx, "agent"), id, def, files); err != nil {
		t.Fatal(err)
	}
	if list, _ := s.List(id); list[0].GetRunning() || list[0].GetApproved() {
		t.Fatalf("changed code is still running or approved: %v", list[0])
	}
	if _, err := s.Call(ctx, id, "double", "", body); err == nil {
		t.Fatal("changed code ran without a new approval")
	}
	trail, _ := rt.Store.Audit(id, 0)
	var actions []string
	for _, e := range trail {
		actions = append(actions, e.Action+" by "+e.Actor)
	}
	want := "service.written by agent, service.started by Studio, service.approved by Dana, service.written by agent"
	if got := strings.Join(actions, ", "); got != want {
		t.Errorf("audit: %s", got)
	}
}

func TestAPythonService(t *testing.T) {
	if _, err := exec.LookPath("python3"); err != nil {
		t.Skip("no python3 on this machine")
	}
	s, _, id := rig(t)
	ctx := context.Background()
	info, err := s.Write(ctx, id, services.Definition{Name: "shout", Language: "python", Description: "Upper case."}, []services.File{{Path: "main.py", Text: pyMain}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Approve(person(ctx), id, "shout", info.Digest); err != nil {
		t.Fatal(err)
	}
	raw, err := s.Call(ctx, id, "shout", "", map[string]any{"rows": []map[string]any{{"name": "ada"}}})
	if err != nil {
		t.Fatalf("%v\n%s", err, strings.Join(s.Log(id, "shout"), "\n"))
	}
	if !strings.Contains(string(raw), `"ADA"`) {
		t.Errorf("answer %s", raw)
	}
	if log := strings.Join(s.Log(id, "shout"), "\n"); !strings.Contains(log, "listening") {
		t.Errorf("log: %s", log)
	}
	if err := s.Stop(person(ctx), id, "shout"); err != nil {
		t.Fatal(err)
	}
	if list, _ := s.List(id); list[0].GetRunning() || list[0].GetError() != "" {
		t.Errorf("after stop: %v", list[0])
	}
}

func TestServicesThatAreNotKept(t *testing.T) {
	s, rt, id := rig(t)
	ctx := context.Background()
	ok := services.Definition{Name: "x", Language: "python", Description: "d"}
	cases := map[string]struct {
		d     services.Definition
		files []services.File
	}{
		"not a file path":       {ok, []services.File{{Path: "main.py", Text: "x"}, {Path: "../outside.py", Text: "x"}}},
		"none starting with":    {ok, []services.File{{Path: "main.py", Text: "x"}, {Path: ".studio/approved.json", Text: "{}"}}},
		"written by Studio":     {ok, []services.File{{Path: "main.py", Text: "x"}, {Path: "service.json", Text: "{}"}}},
		"needs main.py":         {ok, []services.File{{Path: "other.py", Text: "x"}}},
		"needs go.mod":          {services.Definition{Name: "x", Language: "go", Description: "d"}, []services.File{{Path: "main.go", Text: "x"}}},
		"must be go or python":  {services.Definition{Name: "x", Language: "ruby", Description: "d"}, []services.File{{Path: "main.rb", Text: "x"}}},
		"names, never values":   {services.Definition{Name: "x", Language: "python", Description: "d", Env: []string{"sk-live-123"}}, []services.File{{Path: "main.py", Text: "x"}}},
		"not one a service can": {services.Definition{Name: "x", Language: "python", Description: "d", Env: []string{"LOOM_STUDIO_PASSWORD"}}, []services.File{{Path: "main.py", Text: "x"}}},
		"the name must be":      {services.Definition{Name: "../x", Language: "python", Description: "d"}, []services.File{{Path: "main.py", Text: "x"}}},
	}
	for want, c := range cases {
		if _, err := s.Write(ctx, id, c.d, c.files); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("want a refusal with %q, got %v", want, err)
		}
	}
	dir, _ := rt.Store.Dir(id)
	if entries, _ := os.ReadDir(filepath.Join(dir, project.ServicesDir)); len(entries) != 0 {
		t.Errorf("something was written: %v", entries)
	}
}

func TestOnlyAPersonApprovesAndHandOverBuildsForTheMachineItGoesTo(t *testing.T) {
	if _, err := exec.LookPath("go"); err != nil {
		t.Skip("no go on this machine")
	}
	s, rt, id := rig(t)
	ctx := context.Background()
	def := services.Definition{Name: "double", Language: "go", Description: "Doubles n.", Env: []string{"GREETING"}}
	files := []services.File{{Path: "main.go", Text: goMain}, {Path: "go.mod", Text: "module double\n\ngo 1.22\n"}}
	info, err := s.Write(studio.WithActor(ctx, "agent"), id, def, files)
	if err != nil {
		t.Fatal(err)
	}
	for _, who := range []context.Context{ctx, studio.WithActor(ctx, "agent")} {
		if _, err := s.Approve(who, id, "double", info.Digest); err == nil {
			t.Fatal("approved by something that is not a person")
		}
	}
	notes, err := s.Prepare(ctx, id, "windows/amd64")
	if err != nil || len(notes) != 1 || !strings.Contains(notes[0], "not approved") {
		t.Fatalf("code nobody approved: %v %v", notes, err)
	}
	dir, _ := rt.Store.Dir(id)
	sdir, _ := services.Dir(dir, "double")
	if _, err := os.Stat(services.Program(sdir, "windows/amd64")); err == nil {
		t.Fatal("code nobody approved was built")
	}
	if _, err := s.Approve(person(ctx), id, "double", info.Digest); err != nil {
		t.Fatal(err)
	}
	notes, err = s.Prepare(ctx, id, "windows/amd64")
	if err != nil || len(notes) != 1 || !strings.Contains(notes[0], "GREETING") {
		t.Fatalf("%v %v\n%s", notes, err, strings.Join(s.Log(id, "double"), "\n"))
	}
	raw, err := os.ReadFile(services.Program(sdir, "windows/amd64"))
	if err != nil || string(raw[:2]) != "MZ" {
		t.Fatalf("no Windows program: %v", err)
	}
}
