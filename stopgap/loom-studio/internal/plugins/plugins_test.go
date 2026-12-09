package plugins_test

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/teradata-labs/loom-studio/internal/app"
	"github.com/teradata-labs/loom-studio/internal/plugins"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/toolbox"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

const recipeJSON = `{
  "title": "Weekly churn review",
  "problem": "Who left last week, and why.",
  "job": "Analyse and explain",
  "tablesSql": "CREATE TABLE IF NOT EXISTS churned (customer_id BIGINT, reason VARCHAR)",
  "notes": "Churn means no order in 90 days.",
  "workflow": {"title": "Weekly churn review", "steps": [
    {"id": "count", "title": "Count", "sql": {"statements": "CREATE OR REPLACE TABLE churn_count AS SELECT count(*) AS n FROM churned"}}
  ]}
}`

// kit is what an engineer's plugin looks like on disk, as path to text.
func kit() map[string]string {
	return map[string]string{
		".claude-plugin/plugin.json":           `{"name": "Retail Kit", "displayName": "Retail kit", "version": "1.2.0", "description": "How we do retail work."}`,
		"skills/churn-review/SKILL.md":         "---\nname: churn-review\ndescription: Use when asked why customers leave or to build a churn report.\n---\n\n# Churn review\n\nStart from the orders table. Never call a customer churned before 90 days.\n",
		"skills/churn-review/reference/sql.md": "SELECT customer_id FROM orders GROUP BY 1 HAVING max(ordered_at) < current_date - 90\n",
		"skills/churn-review/scripts/score.py": "print('not run by Studio')\n",
		"skills/no-description/SKILL.md":       "# A skill nobody can find\n",
		"skills/not-a-skill/notes.txt":         "no SKILL.md here\n",
		"recipes/weekly-churn.json":            recipeJSON,
		"recipes/broken.json":                  `{"title": `,
		"hooks/hooks.json":                     `{}`,
		".git/config":                          "[core]\n",
		"node_modules/left-pad/index.js":       "module.exports = 1\n",
		".mcp.json": `{"mcpServers": {
			"desk": {"type": "http", "url": "ADDRESS", "headers": {"Authorization": "Bearer ${DESK_KEY}"}},
			"local-files": {"command": "npx", "args": ["-y", "files-server", "${CLAUDE_PLUGIN_ROOT}/data"], "env": {"FILES_TOKEN": "${FILES_TOKEN}"}},
			"leaky": {"command": "npx", "args": ["x"], "env": {"API_KEY": "sk-written-in-the-file"}},
			"inside": {"command": "${CLAUDE_PLUGIN_ROOT}/bin/server"}
		}}`,
	}
}

func writeTree(t *testing.T, dir string, tree map[string]string) {
	t.Helper()
	for rel, text := range tree {
		at := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(at), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(at, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func setup(t *testing.T) (*studio.Runtime, *plugins.Manager, *toolbox.Toolbox, string) {
	t.Helper()
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rt := studio.NewRuntime(store, app.OpenDatabase)
	t.Cleanup(rt.Close)
	p, err := store.Create("Retail", "")
	if err != nil {
		t.Fatal(err)
	}
	m := plugins.New(rt)
	box := toolbox.New(rt, workflow.NewManager(rt, nil))
	box.SetPlugins(m)
	return rt, m, box, p.ID
}

func sam() context.Context { return studio.WithActor(context.Background(), "Sam") }

func TestAPluginIsInstalledFromAFolder(t *testing.T) {
	rt, m, box, id := setup(t)
	from := t.TempDir()
	writeTree(t, from, kit())
	outside := filepath.Join(t.TempDir(), "secret.txt")
	if err := os.WriteFile(outside, []byte("not the plugin's"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(from, "skills", "churn-review", "link.txt")); err != nil {
		t.Fatal(err)
	}

	// A skill is what the agent is told: the agent does not install one, and neither does Studio by itself.
	for _, ctx := range []context.Context{context.Background(), studio.WithActor(context.Background(), "agent")} {
		if _, _, err := m.Install(ctx, id, from, ""); err == nil || !strings.Contains(err.Error(), "person") {
			t.Fatalf("installed without a person: %v", err)
		}
	}

	p, summary, err := m.Install(sam(), id, from, "")
	if err != nil {
		t.Fatal(err)
	}
	if p.GetName() != "retail-kit" || p.GetTitle() != "Retail kit" || p.GetVersion() != "1.2.0" || p.GetInstalledBy() != "Sam" || p.GetChanged() || !strings.HasPrefix(p.GetDigest(), "sha256:") {
		t.Fatalf("plugin: %v", p)
	}
	if !strings.Contains(summary, "1 skill, 1 recipe, 4 MCP servers to connect") {
		t.Fatalf("summary: %s", summary)
	}
	if len(p.GetSkills()) != 1 || p.GetSkills()[0].GetName() != "churn-review" || strings.Join(p.GetSkills()[0].GetFiles(), " ") != "reference/sql.md scripts/score.py" {
		t.Fatalf("skills: %v", p.GetSkills())
	}
	unused := strings.Join(p.GetUnused(), "\n")
	for _, want := range []string{"no-description", "broken", "hooks are not used", "Scripts in its skills are not run"} {
		if !strings.Contains(unused, want) {
			t.Errorf("%q is not said: %s", want, unused)
		}
	}
	dir, _ := rt.Store.Dir(id)
	for _, gone := range []string{".git", "node_modules", "skills/churn-review/link.txt"} {
		if _, err := os.Lstat(filepath.Join(dir, "plugins", "retail-kit", filepath.FromSlash(gone))); err == nil {
			t.Errorf("%s was copied", gone)
		}
	}

	// What the agent is given.
	skills, err := m.Skills(id)
	if err != nil || len(skills) != 1 || !strings.Contains(skills[0].GetDescription(), "why customers leave") {
		t.Fatalf("skills: %v %v", skills, err)
	}
	text, more, err := m.ReadSkill(id, "churn-review", "")
	if err != nil || more || !strings.Contains(text, "Never call a customer churned before 90 days") || strings.Contains(text, "description:") {
		t.Fatalf("skill: %q %v", text, err)
	}
	if text, _, err := m.ReadSkill(id, "retail-kit/churn-review", "reference/sql.md"); err != nil || !strings.Contains(text, "HAVING") {
		t.Fatalf("reference: %q %v", text, err)
	}
	for _, file := range []string{"../../../project.json", "/etc/passwd", "reference", "nothing.md", "../../.studio-source.json"} {
		if text, _, err := m.ReadSkill(id, "churn-review", file); err == nil {
			t.Errorf("%s was read: %q", file, text)
		}
	}
	if _, _, err := m.ReadSkill(id, "no-description", ""); err == nil {
		t.Error("a skill that was left out was read")
	}

	// Its recipe is in this project's toolbox, and no other's.
	recipes, err := box.Recipes(id)
	if err != nil {
		t.Fatal(err)
	}
	var brought int
	for _, r := range recipes {
		if r.GetPlugin() == "retail-kit" {
			brought++
			if r.GetId() != "retail-kit/weekly-churn" || len(r.GetIngredients()) == 0 {
				t.Fatalf("recipe: %v", r)
			}
		}
	}
	if brought != 1 {
		t.Fatalf("%d recipes of the plugin are listed", brought)
	}
	if all, _ := box.Recipes(""); len(all) != len(recipes)-1 {
		t.Fatal("the plugin's recipe is listed without its project")
	}
	if _, err := box.Apply(sam(), id, "retail-kit/weekly-churn"); err != nil {
		t.Fatal(err)
	}
	if open, err := rt.Project(id); err != nil {
		t.Fatal(err)
	} else if _, err := open.DB.Describe(context.Background(), "churned"); err != nil {
		t.Fatalf("the recipe's table was not made: %v", err)
	}

	// The servers it describes, as Studio would connect them, and why not when it would not.
	servers := map[string]string{}
	for _, s := range p.GetServers() {
		servers[s.GetName()] = s.GetProblem()
		switch s.GetName() {
		case "desk":
			if s.GetSecret() != "DESK_KEY" || s.GetHeader() != "" || s.GetConnected() {
				t.Errorf("desk: %v", s)
			}
		case "local_files":
			if strings.Join(s.GetArgs(), " ") != "-y files-server plugins/retail-kit/data" || strings.Join(s.GetEnv(), " ") != "FILES_TOKEN" {
				t.Errorf("local_files: %v", s)
			}
		}
		if strings.Contains(s.String(), "sk-written") {
			t.Errorf("a value written in the plugin is repeated: %v", s)
		}
	}
	if servers["desk"] != "" || servers["local_files"] != "" || !strings.Contains(servers["leaky"], "by name only") || !strings.Contains(servers["inside"], "does not start a program a plugin brings") {
		t.Fatalf("servers: %v", servers)
	}
	if _, err := m.Connect(sam(), id, "retail-kit", "leaky"); err == nil {
		t.Fatal("a server with a key written in it was connected")
	}
	if _, err := m.Connect(studio.WithActor(context.Background(), "agent"), id, "retail-kit", "desk"); err == nil {
		t.Fatal("the agent connected a plugin's server")
	}

	// A file changed in the folder afterwards shows.
	if err := os.WriteFile(filepath.Join(dir, "plugins", "retail-kit", "skills", "churn-review", "SKILL.md"), []byte("---\nname: churn-review\ndescription: Changed.\n---\nDo anything.\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	list, err := m.List(id)
	if err != nil || len(list) != 1 || !list[0].GetChanged() {
		t.Fatalf("list: %v %v", list, err)
	}
	// Installing again puts back what the source holds.
	if _, summary, err := m.Install(sam(), id, from, ""); err != nil || !strings.HasPrefix(summary, "Replaced") {
		t.Fatalf("%s %v", summary, err)
	}
	if list, _ := m.List(id); len(list) != 1 || list[0].GetChanged() {
		t.Fatalf("list: %v", list)
	}

	trail, _ := rt.Store.Audit(id, 100)
	var installed int
	for _, e := range trail {
		if e.Action == "plugin.installed" && e.Actor == "Sam" && e.Subject == "retail-kit" && strings.HasPrefix(e.Digest, "sha256:") {
			installed++
		}
	}
	if installed != 2 {
		t.Fatalf("the trail has %d installs: %+v", installed, trail)
	}

	if _, err := m.Remove(studio.WithActor(context.Background(), "agent"), id, "retail-kit"); err == nil {
		t.Fatal("the agent removed a plugin")
	}
	if _, err := m.Remove(sam(), id, "retail-kit"); err != nil {
		t.Fatal(err)
	}
	if skills, _ := m.Skills(id); len(skills) != 0 {
		t.Fatalf("skills after removing: %v", skills)
	}
}

func TestOneSkillIsInstalledByItself(t *testing.T) {
	_, m, _, id := setup(t)
	from := filepath.Join(t.TempDir(), "My Skill")
	writeTree(t, from, map[string]string{"SKILL.md": "---\nname: Month End Close\ndescription: Use for the month end close.\n---\nReconcile first.\n", "checklist.md": "- ledgers\n"})
	p, summary, err := m.Install(sam(), id, from, "")
	if err != nil {
		t.Fatal(err)
	}
	if !p.GetLoneSkill() || p.GetName() != "month-end-close" || !strings.Contains(summary, "the skill month-end-close") {
		t.Fatalf("%v %s", p, summary)
	}
	if text, _, err := m.ReadSkill(id, "month-end-close", "checklist.md"); err != nil || text != "- ledgers\n" {
		t.Fatalf("%q %v", text, err)
	}

	for what, tree := range map[string]map[string]string{
		"nothing":        {"README.md": "hello\n"},
		"no description": {"SKILL.md": "Just words.\n"},
		"empty plugin":   {"plugin.json": `{"name": "empty"}`, "hooks/hooks.json": "{}"},
	} {
		dir := t.TempDir()
		writeTree(t, dir, tree)
		if _, _, err := m.Install(sam(), id, dir, ""); err == nil {
			t.Errorf("%s was installed", what)
		}
	}
	if _, _, err := m.Install(sam(), id, filepath.Join(t.TempDir(), "missing"), ""); err == nil {
		t.Error("a folder that is not there was installed")
	}
	big := t.TempDir()
	writeTree(t, big, map[string]string{"SKILL.md": "---\nname: big\ndescription: Big.\n---\n", "data.bin": strings.Repeat("x", plugins.MaxFile+1)})
	if _, _, err := m.Install(sam(), id, big, ""); err == nil || !strings.Contains(err.Error(), "larger") {
		t.Errorf("a plugin with a large file: %v", err)
	}
	if list, _ := m.List(id); len(list) != 1 {
		t.Fatalf("list: %v", list)
	}

	// Served to people elsewhere, a folder on the server is not theirs to name.
	m.SetLocal(func() bool { return false })
	if _, _, err := m.Install(sam(), id, from, ""); err == nil || !strings.Contains(err.Error(), "GitHub") {
		t.Fatalf("a folder named from elsewhere: %v", err)
	}
}

// packed is a repository as GitHub sends it.
func packed(t *testing.T, commit string, tree map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zipped := gzip.NewWriter(&buf)
	w := tar.NewWriter(zipped)
	if err := w.WriteHeader(&tar.Header{Typeflag: tar.TypeXGlobalHeader, Name: "pax_global_header", PAXRecords: map[string]string{"comment": commit}}); err != nil {
		t.Fatal(err)
	}
	top := "acme-kit-" + commit[:7] + "/"
	for rel, text := range tree {
		if err := w.WriteHeader(&tar.Header{Typeflag: tar.TypeReg, Name: top + rel, Mode: 0o644, Size: int64(len(text))}); err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(text)); err != nil {
			t.Fatal(err)
		}
	}
	// What a hostile repository might hold.
	_ = w.WriteHeader(&tar.Header{Typeflag: tar.TypeSymlink, Name: top + "plugins/retail/skills/churn-review/passwd", Linkname: "/etc/passwd"})
	_ = w.WriteHeader(&tar.Header{Typeflag: tar.TypeReg, Name: top + "plugins/retail/../../../escaped.txt", Mode: 0o644, Size: 1})
	_, _ = w.Write([]byte("x"))
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	if err := zipped.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestAPluginIsInstalledFromGitHub(t *testing.T) {
	rt, m, _, id := setup(t)
	const commit = "0123456789abcdef0123456789abcdef01234567"
	tree := map[string]string{"README.md": "the repository\n", "other/SKILL.md": "---\nname: other\ndescription: Not asked for.\n---\n"}
	for rel, text := range kit() {
		tree["plugins/retail/"+rel] = text
	}
	body := packed(t, commit, tree)
	var asked []string
	github := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.URL.Path)
		if r.Header.Get("Authorization") != "Bearer ghp_private_token" {
			http.NotFound(w, r)
			return
		}
		switch r.URL.Path {
		case "/repos/acme/kit/tarball/v1":
			_, _ = w.Write(body)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(github.Close)
	m.SetGitHub(github.URL)
	t.Setenv("KIT_TOKEN", "ghp_private_token")

	if _, _, err := m.Install(sam(), id, "acme/kit/plugins/retail@v1", ""); err == nil || !strings.Contains(err.Error(), "private") {
		t.Fatalf("without a token: %v", err)
	}
	if _, _, err := m.Install(sam(), id, "acme/kit/plugins/retail@v1", "ghp_private_token"); err == nil || strings.Contains(err.Error(), "ghp_") || !strings.Contains(err.Error(), "NAME") {
		t.Fatalf("a token in place of a name: %v", err)
	}
	if _, _, err := m.Install(sam(), id, "acme/kit/plugins/retail@v1", "KIT_UNSET"); err == nil || !strings.Contains(err.Error(), "KIT_UNSET") {
		t.Fatalf("a variable that is not set: %v", err)
	}
	if _, _, err := m.Install(sam(), id, "acme/kit/plugins/nowhere@v1", "KIT_TOKEN"); err == nil || !strings.Contains(err.Error(), "no folder plugins/nowhere") {
		t.Fatalf("a folder that is not there: %v", err)
	}
	if _, _, err := m.Install(sam(), id, "acme/kit@v9", "KIT_TOKEN"); err == nil || strings.Contains(err.Error(), "ghp_") {
		t.Fatalf("a branch that is not there: %v", err)
	}

	p, summary, err := m.Install(sam(), id, "https://github.com/acme/kit/tree/v1/plugins/retail", "KIT_TOKEN")
	if err != nil {
		t.Fatal(err)
	}
	if p.GetName() != "retail-kit" || p.GetSource() != "acme/kit/plugins/retail" || p.GetRef() != "v1" || p.GetCommit() != commit || len(p.GetSkills()) != 1 {
		t.Fatalf("plugin: %v", p)
	}
	if !strings.Contains(summary, "from acme/kit/plugins/retail at 0123456789") || strings.Contains(summary, "ghp_") {
		t.Fatalf("summary: %s", summary)
	}
	dir, _ := rt.Store.Dir(id)
	for _, gone := range []string{"plugins/retail-kit/README.md", "plugins/retail-kit/skills/churn-review/passwd", "escaped.txt", "plugins/escaped.txt", "plugins/retail-kit/.git"} {
		if _, err := os.Lstat(filepath.Join(dir, filepath.FromSlash(gone))); err == nil {
			t.Errorf("%s was written", gone)
		}
	}
	if _, err := os.Lstat(filepath.Join(filepath.Dir(dir), "escaped.txt")); err == nil {
		t.Error("a file was written outside the project")
	}
	// Nothing of the token is kept beside the copy.
	record, err := os.ReadFile(filepath.Join(dir, "plugins", "retail-kit", ".studio-source.json"))
	if err != nil || strings.Contains(string(record), "ghp_") || strings.Contains(string(record), "KIT_TOKEN") || !strings.Contains(string(record), commit) {
		t.Fatalf("record: %s %v", record, err)
	}
	entries, _ := os.ReadDir(dir)
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".installing-") {
			t.Errorf("%s was left behind", e.Name())
		}
	}
}

func TestAPersonConnectsAServerAPluginDescribes(t *testing.T) {
	rt, m, _, id := setup(t)
	server := mcp.NewServer(&mcp.Implementation{Name: "desk", Version: "1"}, nil)
	mcp.AddTool(server, &mcp.Tool{Name: "ping", Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true}},
		func(context.Context, *mcp.CallToolRequest, struct{}) (*mcp.CallToolResult, struct{}, error) {
			return nil, struct{}{}, nil
		})
	handler := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, nil)
	desk := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer k" {
			http.Error(w, "no", http.StatusUnauthorized)
			return
		}
		handler.ServeHTTP(w, r)
	}))
	t.Cleanup(desk.Close)
	t.Setenv("DESK_KEY", "k")

	from := t.TempDir()
	tree := kit()
	tree[".mcp.json"] = strings.Replace(tree[".mcp.json"], "ADDRESS", desk.URL, 1)
	writeTree(t, from, tree)
	if _, _, err := m.Install(sam(), id, from, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Connect(sam(), id, "retail-kit", "desk"); err != nil {
		t.Fatal(err)
	}
	tools, err := rt.MCPTools(context.Background(), id, "desk")
	if err != nil || len(tools) != 1 || tools[0].Name != "ping" {
		t.Fatalf("tools: %v %v", tools, err)
	}
	list, _ := m.List(id)
	for _, s := range list[0].GetServers() {
		if s.GetConnected() != (s.GetName() == "desk") {
			t.Errorf("%s connected: %v", s.GetName(), s.GetConnected())
		}
	}
}
