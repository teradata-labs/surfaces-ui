// Package loom sets up a Loom server as Studio's agent. Nothing of Loom is
// in this repository: Studio writes a configuration folder for the `looms`
// program, starts it, and talks to its HTTP gateway. The configuration
// names Studio's tools as an MCP server and one agent that builds apps.
package loom

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"gopkg.in/yaml.v3"

	"github.com/teradata-labs/loom-studio/internal/agentfiles"
)

// AgentID is the Loom agent that builds apps.
const AgentID = "studio-builder"

// TokenEnv is the environment variable the Loom server reads Studio's tools token from.
const TokenEnv = "LOOM_STUDIO_TOOLS_TOKEN"

//go:embed prompt.md
var studioPrompt string

// SystemPrompt is what the agent is told: how to work in Studio, then how app documents are written.
func SystemPrompt() string { return studioPrompt + agentfiles.AppPrompt }

// Config is what Studio decides about its Loom server.
type Config struct {
	// Dir is the folder the configuration is written to and Loom keeps its data in.
	Dir string
	// ToolsURL is Studio's MCP endpoint, e.g. http://127.0.0.1:5240/mcp.
	ToolsURL string
	// GRPCPort and HTTPPort are the ports the Loom server listens on, on this machine only.
	GRPCPort, HTTPPort int
	// Provider and Model choose the model; empty leaves Loom's own setting.
	Provider, Model string
	// PatternsDir is a folder of Loom pattern files (its Teradata libraries among them) for the agent to draw on;
	// empty leaves Loom's own: the patterns folder of its data directory.
	PatternsDir string
}

// URL is the Loom server's HTTP gateway.
func (c Config) URL() string { return "http://127.0.0.1:" + strconv.Itoa(c.HTTPPort) }

// Files returns the configuration as file contents by path relative to Dir.
// No secret is in them: the tools token is named by environment variable.
func Files(c Config) (map[string]string, error) {
	server := map[string]any{
		"server": map[string]any{"host": "127.0.0.1", "port": c.GRPCPort, "http_port": c.HTTPPort},
		"mcp": map[string]any{"servers": map[string]any{"studio": map[string]any{
			"transport": "streamable-http",
			"url":       c.ToolsURL,
			"headers":   map[string]string{"Authorization": "Bearer ${" + TokenEnv + "}"},
			"enabled":   true,
		}}},
		// Studio's agent is the only one this server needs.
		"skip_embedded_agents": true,
	}
	if c.PatternsDir != "" {
		server["patterns_dir"] = c.PatternsDir
	}
	if c.Provider != "" {
		llm := map[string]any{"provider": c.Provider}
		if c.Model != "" {
			llm[c.Provider+"_model"] = c.Model
		}
		server["llm"] = llm
	}
	agent := map[string]any{
		"apiVersion": "loom/v1",
		"kind":       "Agent",
		"metadata":   map[string]any{"name": AgentID, "description": "Builds and changes one small app in Loom Studio from a conversation."},
		"spec": map[string]any{
			"system_prompt": SystemPrompt(),
			"tools":         map[string]any{"mcp": []any{map[string]any{"server": "studio", "tools": []string{"*"}}}},
		},
	}
	out := map[string]string{}
	for path, value := range map[string]any{"looms.yaml": server, filepath.Join("agents", AgentID+".yaml"): agent} {
		raw, err := yaml.Marshal(value)
		if err != nil {
			return nil, err
		}
		out[path] = string(raw)
	}
	return out, nil
}

// Write writes the configuration into c.Dir.
func Write(c Config) error {
	files, err := Files(c)
	if err != nil {
		return err
	}
	for path, text := range files {
		full := filepath.Join(c.Dir, path)
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(full, []byte(text), 0o644); err != nil {
			return err
		}
	}
	return nil
}

// FreePort asks the system for a port nothing is listening on.
func FreePort() (int, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port, nil
}

// Process is a running Loom server.
type Process struct {
	cmd  *exec.Cmd
	done chan struct{}
	mu   sync.Mutex
	err  error
}

// Start writes the configuration and runs the `looms` program at bin with
// it, giving it the tools token by environment. It returns once the
// gateway answers, or with the reason it did not.
func Start(ctx context.Context, bin string, c Config, toolsToken string, logTo *os.File) (*Process, error) {
	if err := Write(c); err != nil {
		return nil, err
	}
	cmd := exec.Command(bin, "serve", "--config", filepath.Join(c.Dir, "looms.yaml"), "--minimal-tools")
	// Loom gets the environment, for its model key, but not the password people sign in to Studio with.
	for _, pair := range os.Environ() {
		if !strings.HasPrefix(pair, "LOOM_STUDIO_PASSWORD=") {
			cmd.Env = append(cmd.Env, pair)
		}
	}
	cmd.Env = append(cmd.Env, "LOOM_DATA_DIR="+c.Dir, TokenEnv+"="+toolsToken)
	cmd.Dir = c.Dir
	tie(cmd)
	cmd.Stdout, cmd.Stderr = logTo, logTo
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("the Loom server at %s could not be started: %w", bin, err)
	}
	p := &Process{cmd: cmd, done: make(chan struct{})}
	go func() {
		err := cmd.Wait()
		p.mu.Lock()
		p.err = err
		p.mu.Unlock()
		close(p.done)
	}()
	deadline := time.NewTimer(60 * time.Second)
	defer deadline.Stop()
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	client := &http.Client{Timeout: time.Second}
	for {
		select {
		case <-p.done:
			return nil, fmt.Errorf("the Loom server stopped as it started (%v); its output is in %s", p.Err(), logTo.Name())
		case <-deadline.C:
			p.Stop()
			return nil, errors.New("the Loom server did not answer within a minute")
		case <-ctx.Done():
			p.Stop()
			return nil, ctx.Err()
		case <-tick.C:
			res, err := client.Get(c.URL() + "/health")
			if err == nil {
				res.Body.Close()
				if res.StatusCode == http.StatusOK {
					return p, nil
				}
			}
		}
	}
}

// Err is why the process ended, once it has.
func (p *Process) Err() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.err
}

// Done is closed when the process has ended.
func (p *Process) Done() <-chan struct{} { return p.done }

// Stop ends the process and waits for it.
func (p *Process) Stop() {
	_ = p.cmd.Process.Signal(os.Interrupt)
	select {
	case <-p.done:
	case <-time.After(5 * time.Second):
		_ = p.cmd.Process.Kill()
		<-p.done
	}
}

// FindAgent asks a Loom server for the id of Studio's agent. Loom gives each
// agent an id of its own when it loads it, so the name is not enough to
// address it.
func FindAgent(ctx context.Context, baseURL string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/v1/agents", nil)
	if err != nil {
		return "", err
	}
	res, err := (&http.Client{Timeout: 5 * time.Second}).Do(req)
	if err != nil {
		return "", fmt.Errorf("the Loom server at %s did not answer: %w", baseURL, err)
	}
	defer res.Body.Close()
	var listed struct {
		Agents []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"agents"`
	}
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("the Loom server at %s answered %s when asked for its agents", baseURL, res.Status)
	}
	if err := json.NewDecoder(res.Body).Decode(&listed); err != nil {
		return "", fmt.Errorf("the Loom server's list of agents could not be read: %w", err)
	}
	for _, agent := range listed.Agents {
		if agent.Name == AgentID {
			return agent.ID, nil
		}
	}
	return "", fmt.Errorf("the Loom server at %s has no agent named %s. Add Studio's agent file to its agents folder", baseURL, AgentID)
}
