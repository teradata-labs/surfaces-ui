package loom_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/teradata-labs/loom-studio/internal/api"
	"github.com/teradata-labs/loom-studio/internal/loom"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/server"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

type noDB struct{}

func (noDB) Tables(context.Context) ([]studio.Table, error)          { return nil, nil }
func (noDB) Describe(context.Context, string) (*studio.Table, error) { return nil, nil }
func (noDB) Select(context.Context, string, int) ([]string, [][]any, bool, error) {
	return nil, nil, false, nil
}
func (noDB) Change(context.Context, string) (string, error)             { return "", nil }
func (noDB) Exec(context.Context, []studio.Statement) (int64, error)    { return 0, nil }
func (noDB) Try(context.Context, []studio.Statement) error              { return nil }
func (noDB) Attach(context.Context, string, string, string, bool) error { return nil }
func (noDB) Detach(context.Context, string) error                       { return nil }
func (noDB) ImportFile(context.Context, string, string) (int64, error)  { return 0, nil }
func (noDB) Mounts() []studio.Mount                                     { return nil }
func (noDB) Close() error                                               { return nil }

// A real Loom server, started on the configuration Studio writes, must list Studio's agent and reach Studio's
// tools with the token. Runs only when LOOM_STUDIO_TEST_LOOMS is the path of a looms program; Loom needs a model
// key to start (ANTHROPIC_API_KEY for the anthropic provider), though this test sends no message to a model.
func TestARealLoomServerSeesTheAgentAndTheTools(t *testing.T) {
	bin := os.Getenv("LOOM_STUDIO_TEST_LOOMS")
	if bin == "" {
		t.Skip("LOOM_STUDIO_TEST_LOOMS is not set")
	}
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rt := studio.NewRuntime(store, func(string) (studio.Database, error) { return noDB{}, nil })
	const token = "test-token"
	tools := httptest.NewServer(server.New(server.Options{Runtime: rt, Setup: func() api.Setup { return api.Setup{} }, ToolsToken: token}))
	defer tools.Close()

	grpcPort, _ := loom.FreePort()
	httpPort, _ := loom.FreePort()
	dir := t.TempDir()
	cfg := loom.Config{Dir: dir, ToolsURL: tools.URL + "/mcp", GRPCPort: grpcPort, HTTPPort: httpPort, Provider: "anthropic", Model: os.Getenv("LOOM_STUDIO_TEST_MODEL")}
	logFile, _ := os.Create(filepath.Join(dir, "looms.log"))
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	proc, err := loom.Start(ctx, bin, cfg, token, logFile)
	if err != nil {
		out, _ := os.ReadFile(logFile.Name())
		t.Fatalf("%v\n%s", err, tail(string(out)))
	}
	defer proc.Stop()

	get := func(path string) string {
		res, err := http.Get(cfg.URL() + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		if res.StatusCode != 200 {
			out, _ := os.ReadFile(logFile.Name())
			t.Fatalf("%s: %d %s\n%s", path, res.StatusCode, body, tail(string(out)))
		}
		return string(body)
	}
	agents := get("/v1/agents")
	t.Logf("agents: %.600s", agents)
	if id, err := loom.FindAgent(ctx, cfg.URL()); err != nil || !strings.Contains(agents, id) {
		t.Fatalf("FindAgent: %q %v", id, err)
	}
	if !strings.Contains(agents, loom.AgentID) {
		t.Fatalf("Loom does not list the agent: %s", agents)
	}
	var listed struct {
		Tools []struct {
			Name string `json:"name"`
		} `json:"tools"`
	}
	body := get("/v1/mcp/servers/studio/tools")
	if err := json.Unmarshal([]byte(body), &listed); err != nil {
		t.Fatalf("%v: %s", err, body)
	}
	have := map[string]bool{}
	for _, tool := range listed.Tools {
		have[tool.Name] = true
	}
	for _, want := range []string{"read_context", "write_app", "change_database", "query", "component_docs"} {
		if !have[want] {
			t.Errorf("Loom does not see the tool %s; it sees %v", want, have)
		}
	}
}

func tail(text string) string {
	if len(text) > 3000 {
		return text[len(text)-3000:]
	}
	return text
}
