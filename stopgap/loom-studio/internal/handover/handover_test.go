package handover_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/teradata-labs/loom-studio/internal/handover"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

type closes struct {
	studio.Database
	closed *int
}

func (c closes) Close() error { *c.closed++; return nil }

func setUp(t *testing.T) (*studio.Runtime, string, string, *int) {
	t.Helper()
	base := t.TempDir()
	store, err := project.NewStore(filepath.Join(base, "workspace"))
	if err != nil {
		t.Fatal(err)
	}
	closed := 0
	rt := studio.NewRuntime(store, func(string) (studio.Database, error) { return closes{closed: &closed}, nil })
	m, err := store.Create("Claims intake", "Reads claim forms\ninto a table.")
	if err != nil {
		t.Fatal(err)
	}
	dir, _ := store.Dir(m.ID)
	files := map[string]string{
		project.ConversationFile: `{"messages":["what the builder said"]}`,
		"data/app.duckdb":        "rows",
		"data/.fetched-1.json":   "scratch",
		"data/.x.json.1.tmp":     "half written",
		studio.ConnectionsFile: `[{"name":"warehouse","kind":"teradata","url":"https://td.example.com/api/query","system":"prod","user":"svc","secret":"TD_PASSWORD"},
			{"name":"team","kind":"webhook","secret":"TEAM_HOOK"},
			{"name":"local","kind":"api","url":"http://localhost:9000"}]`,
	}
	for name, text := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink("/etc/hostname", filepath.Join(dir, "link")); err != nil {
		t.Fatal(err)
	}
	return rt, m.ID, base, &closed
}

func read(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestAFolderThatRunsOnItsOwn(t *testing.T) {
	rt, id, base, closed := setUp(t)
	if _, err := rt.Project(id); err != nil {
		t.Fatal(err)
	}
	programs := t.TempDir()
	for _, name := range []string{"studiod", "looms"} {
		if err := os.WriteFile(filepath.Join(programs, name), []byte("program "+name), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	res, err := handover.Export(context.Background(), rt, id, handover.Options{
		Studiod: filepath.Join(programs, "studiod"), Looms: filepath.Join(programs, "looms"), Provider: "anthropic", Model: "some-model",
	})
	if err != nil {
		t.Fatal(err)
	}
	if want := filepath.Join(base, "handover-"+id); res.Directory != want {
		t.Fatalf("written to %s, want %s", res.Directory, want)
	}
	if *closed != 1 {
		t.Errorf("the database was closed %d times before the copy, want once", *closed)
	}

	copied := filepath.Join(res.Directory, "workspace", id)
	if got := read(t, filepath.Join(copied, "data", "app.duckdb")); got != "rows" {
		t.Errorf("database copied as %q", got)
	}
	for _, kept := range []string{project.ManifestFile, "app.json", studio.ConnectionsFile, project.AuditFile} {
		if _, err := os.Stat(filepath.Join(copied, kept)); err != nil {
			t.Errorf("%s was not copied: %v", kept, err)
		}
	}
	for _, left := range []string{project.ConversationFile, "data/.fetched-1.json", "data/.x.json.1.tmp", "link"} {
		if _, err := os.Lstat(filepath.Join(copied, left)); !os.IsNotExist(err) {
			t.Errorf("%s should have been left out (%v)", left, err)
		}
	}
	for _, name := range []string{"studiod", "looms"} {
		info, err := os.Stat(filepath.Join(res.Directory, "bin", name))
		if err != nil || info.Mode()&0o100 == 0 {
			t.Errorf("bin/%s is not a program that can be run: %v", name, err)
		}
	}

	start := read(t, filepath.Join(res.Directory, "start.sh"))
	for _, want := range []string{"--project " + id, `--workspace "$here/workspace"`, `--loom-bin "$here/bin/looms"`, "--provider anthropic", "--model some-model", "${LOOM_STUDIO_ADDR:-127.0.0.1:5240}", "# Starts Claims intake."} {
		if !strings.Contains(start, want) {
			t.Errorf("start.sh lacks %q:\n%s", want, start)
		}
	}
	env := read(t, filepath.Join(res.Directory, "env.example"))
	for _, name := range []string{"LOOM_STUDIO_PASSWORD=\n", "LOOM_LLM_ANTHROPIC_API_KEY=\n", "TD_PASSWORD=\n", "TEAM_HOOK=\n", "LOOM_STUDIO_ADDR=\n"} {
		if !strings.Contains(env, name) {
			t.Errorf("env.example lacks %q:\n%s", name, env)
		}
	}
	readme := read(t, filepath.Join(res.Directory, "README.md"))
	for _, want := range []string{"# Claims intake", "Reads claim forms into a table.", "comes with the agent", "`warehouse` (teradata), reads `TD_PASSWORD`", "The connection local points at this machine"} {
		if !strings.Contains(readme, want) {
			t.Errorf("README.md lacks %q:\n%s", want, readme)
		}
	}
	if !strings.Contains(read(t, filepath.Join(res.Directory, "Dockerfile")), "Not tested") {
		t.Error("the container file does not say it is untested")
	}

	trail, err := rt.Store.Audit(id, 0)
	if err != nil {
		t.Fatal(err)
	}
	if last := trail[len(trail)-1]; last.Action != "project.handed-over" {
		t.Errorf("the last audit line is %q", last.Action)
	}
	// The project still opens where it was built.
	if _, err := rt.Project(id); err != nil {
		t.Fatal(err)
	}
}

func TestWithoutProgramsItSaysWhatIsMissing(t *testing.T) {
	rt, id, _, _ := setUp(t)
	res, err := handover.Export(context.Background(), rt, id, handover.Options{Directory: filepath.Join(t.TempDir(), "out")})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(strings.Join(res.Notes, "\n"), "Put the studiod program") {
		t.Errorf("notes do not say studiod is missing: %q", res.Notes)
	}
	start := read(t, filepath.Join(res.Directory, "start.sh"))
	if strings.Contains(start, "loom-bin") {
		t.Errorf("start.sh starts an agent that is not in the folder:\n%s", start)
	}
	if !strings.Contains(read(t, filepath.Join(res.Directory, "README.md")), "comes without an agent") {
		t.Error("README.md does not say there is no agent")
	}
	if strings.Contains(read(t, filepath.Join(res.Directory, "env.example")), "LOOM_LLM") {
		t.Error("env.example asks for a model key with no agent")
	}
}

func TestWhereItRefusesToWrite(t *testing.T) {
	rt, id, _, _ := setUp(t)
	ctx := context.Background()
	full := t.TempDir()
	if err := os.WriteFile(filepath.Join(full, "notes.txt"), []byte("mine"), 0o644); err != nil {
		t.Fatal(err)
	}
	cases := map[string]handover.Options{
		"inside the workspace":   {Directory: filepath.Join(rt.Store.Root(), "out")},
		"already has files":      {Directory: full},
		"cannot be written into": {Directory: filepath.Join(t.TempDir(), "o"), Looms: "x", Model: "m; rm -rf /"},
	}
	for want, o := range cases {
		if _, err := handover.Export(ctx, rt, id, o); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("want an error with %q, got %v", want, err)
		}
	}
	if _, err := handover.Export(ctx, rt, "nothing-here", handover.Options{}); err == nil {
		t.Error("a project that is not there was handed over")
	}
	if got := read(t, filepath.Join(full, "notes.txt")); got != "mine" {
		t.Errorf("a file that was there was changed to %q", got)
	}
}
