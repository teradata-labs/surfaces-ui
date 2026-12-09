package handover_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/teradata-labs/loom-studio/internal/bundle"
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
	// As a container: the project goes into the image as a seed and lives on a disk, the names of the
	// variables are passed through and never a value, and the guide says what was not tried.
	image := read(t, filepath.Join(res.Directory, "Dockerfile"))
	for _, want := range []string{"COPY --chown=studio workspace ./seed", "VOLUME /data", "USER studio", "--healthcheck"} {
		if !strings.Contains(image, want) {
			t.Errorf("Dockerfile lacks %q:\n%s", want, image)
		}
	}
	start := read(t, filepath.Join(res.Directory, "container-start.sh"))
	for _, want := range []string{`if [ ! -d "$data/` + id + `" ]`, "${PORT:-5240}", "--project " + id + " ", "--loom-bin /srv/app/bin/looms"} {
		if !strings.Contains(start, want) {
			t.Errorf("container-start.sh lacks %q:\n%s", want, start)
		}
	}
	compose := read(t, filepath.Join(res.Directory, "compose.yaml"))
	for _, want := range []string{"LOOM_STUDIO_PASSWORD: ${LOOM_STUDIO_PASSWORD:?", "TD_PASSWORD: ${TD_PASSWORD:-}", "- data:/data"} {
		if !strings.Contains(compose, want) {
			t.Errorf("compose.yaml lacks %q:\n%s", want, compose)
		}
	}
	deploy := read(t, filepath.Join(res.Directory, "DEPLOY.md"))
	for _, want := range []string{"One instance", "A disk that is kept", "`TD_PASSWORD`", "/healthz", "None of these has been tried"} {
		if !strings.Contains(deploy, want) {
			t.Errorf("DEPLOY.md lacks %q:\n%s", want, deploy)
		}
	}
	for _, text := range []string{image, start, compose, deploy} {
		if strings.Contains(text, "hunter2") || strings.Contains(text, "s3cret") {
			t.Error("a secret's value is in a container file")
		}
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

func TestOneProgramWithTheProjectInside(t *testing.T) {
	rt, id, _, _ := setUp(t)
	programs := t.TempDir()
	for _, name := range []string{"studiod", "looms", "studiod-windows-amd64.exe", "looms-windows-amd64.exe", "studiod-darwin-arm64"} {
		if err := os.WriteFile(filepath.Join(programs, name), []byte("program "+name), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	ctx := context.Background()
	out := filepath.Join(t.TempDir(), "out")
	res, err := handover.Export(ctx, rt, id, handover.Options{Directory: out, Single: true, Studiod: filepath.Join(programs, "studiod"), Looms: filepath.Join(programs, "looms"), Provider: "anthropic", Model: "some-model"})
	if err != nil {
		t.Fatal(err)
	}
	program := filepath.Join(out, id)
	raw := read(t, program)
	if !strings.HasPrefix(raw, "program studiod") {
		t.Fatalf("the program does not start with studiod")
	}
	for _, gone := range []string{"start.sh", "Dockerfile", "workspace", "bin"} {
		if _, err := os.Stat(filepath.Join(out, gone)); !os.IsNotExist(err) {
			t.Errorf("%s was written beside one program", gone)
		}
	}
	inside, err := bundle.Open(program)
	if err != nil || inside == nil {
		t.Fatalf("no project inside: %v", err)
	}
	defer inside.Close()
	if m := inside.Manifest; m.Project != id || !m.Agent || m.Provider != "anthropic" || m.Model != "some-model" || m.Target != handover.Host() {
		t.Errorf("manifest %+v", m)
	}
	data := filepath.Join(t.TempDir(), "data")
	looms, err := inside.Unpack(data, project.ValidID)
	if err != nil {
		t.Fatal(err)
	}
	if read(t, looms) != "program looms" {
		t.Error("Loom's server did not come out whole")
	}
	if info, _ := os.Stat(looms); info.Mode()&0o100 == 0 {
		t.Error("Loom's server cannot be run")
	}
	if got := read(t, filepath.Join(data, id, "data", "app.duckdb")); got != "rows" {
		t.Errorf("database unpacked as %q", got)
	}
	for _, left := range []string{project.ConversationFile, "data/.fetched-1.json", "link"} {
		if _, err := os.Lstat(filepath.Join(data, id, left)); !os.IsNotExist(err) {
			t.Errorf("%s is inside the program", left)
		}
	}
	// From the first run on the project is the customer's: starting again writes over nothing.
	if err := os.WriteFile(filepath.Join(data, id, "data", "app.duckdb"), []byte("their rows"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := inside.Unpack(data, project.ValidID); err != nil {
		t.Fatal(err)
	}
	if got := read(t, filepath.Join(data, id, "data", "app.duckdb")); got != "their rows" {
		t.Errorf("a second start wrote over the project: %q", got)
	}
	if !strings.Contains(read(t, filepath.Join(out, "README.md")), id+"-data") {
		t.Error("README.md does not say where the project is kept")
	}

	// Another kind of machine takes its programs from the programs folder.
	win := filepath.Join(t.TempDir(), "win")
	res, err = handover.Export(ctx, rt, id, handover.Options{Directory: win, Single: true, Target: "windows/amd64", Programs: programs, Studiod: filepath.Join(programs, "studiod"), Looms: filepath.Join(programs, "looms")})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(read(t, filepath.Join(win, id+".exe")), "program studiod-windows-amd64.exe") {
		t.Errorf("the Windows program is not the Windows studiod: %v", res.Files)
	}
	for want, o := range map[string]handover.Options{
		"no Loom server for darwin/arm64":    {Single: true, Target: "darwin/arm64", Programs: programs, Looms: filepath.Join(programs, "looms")},
		"no studiod program for linux/arm64": {Single: true, Target: "linux/arm64", Programs: programs},
		"not a kind of machine":              {Single: true, Target: "plan9/386", Programs: programs},
	} {
		o.Directory = filepath.Join(t.TempDir(), "o")
		if _, err := handover.Export(ctx, rt, id, o); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("want an error with %q, got %v", want, err)
		}
	}
	// A folder for Windows starts with a command file.
	folder := filepath.Join(t.TempDir(), "folder")
	if _, err := handover.Export(ctx, rt, id, handover.Options{Directory: folder, Target: "windows/amd64", Programs: programs, Looms: filepath.Join(programs, "looms")}); err != nil {
		t.Fatal(err)
	}
	cmd := read(t, filepath.Join(folder, "start.cmd"))
	if !strings.Contains(cmd, `bin\studiod.exe`) || !strings.Contains(cmd, `bin\looms.exe`) || !strings.Contains(cmd, "--project "+id) {
		t.Errorf("start.cmd:\n%s", cmd)
	}
	if _, err := os.Stat(filepath.Join(folder, "Dockerfile")); !os.IsNotExist(err) {
		t.Error("a container file was written for Windows")
	}
}

func TestAProgramWithNothingInside(t *testing.T) {
	plain := filepath.Join(t.TempDir(), "plain")
	if err := os.WriteFile(plain, []byte(strings.Repeat("not an archive ", 500)), 0o755); err != nil {
		t.Fatal(err)
	}
	if inside, err := bundle.Open(plain); inside != nil || err != nil {
		t.Errorf("found %v, %v in a plain program", inside, err)
	}
}
