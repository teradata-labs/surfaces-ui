package loom

import (
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestFilesNameTheToolsAndHoldNoSecret(t *testing.T) {
	files, err := Files(Config{Dir: "/x", ToolsURL: "http://127.0.0.1:5240/mcp", GRPCPort: 60111, HTTPPort: 5111, Provider: "anthropic", Model: "claude-sonnet-5-5"})
	if err != nil {
		t.Fatal(err)
	}
	var server struct {
		Server struct {
			Host     string `yaml:"host"`
			Port     int    `yaml:"port"`
			HTTPPort int    `yaml:"http_port"`
		} `yaml:"server"`
		MCP struct {
			Servers map[string]struct {
				Transport string            `yaml:"transport"`
				URL       string            `yaml:"url"`
				Headers   map[string]string `yaml:"headers"`
			} `yaml:"servers"`
		} `yaml:"mcp"`
		LLM map[string]string `yaml:"llm"`
	}
	if err := yaml.Unmarshal([]byte(files["looms.yaml"]), &server); err != nil {
		t.Fatal(err)
	}
	if server.Server.Host != "127.0.0.1" || server.Server.HTTPPort != 5111 || server.Server.Port != 60111 {
		t.Fatalf("server: %+v", server.Server)
	}
	studio := server.MCP.Servers["studio"]
	if studio.URL != "http://127.0.0.1:5240/mcp" || studio.Transport != "streamable-http" || studio.Headers["Authorization"] != "Bearer ${LOOM_STUDIO_TOOLS_TOKEN}" {
		t.Fatalf("tools: %+v", studio)
	}
	if server.LLM["provider"] != "anthropic" || server.LLM["anthropic_model"] != "claude-sonnet-5-5" {
		t.Fatalf("llm: %v", server.LLM)
	}

	var agent struct {
		Kind     string `yaml:"kind"`
		Metadata struct {
			Name string `yaml:"name"`
		} `yaml:"metadata"`
		Spec struct {
			SystemPrompt string `yaml:"system_prompt"`
			Tools        struct {
				MCP []struct {
					Server string   `yaml:"server"`
					Tools  []string `yaml:"tools"`
				} `yaml:"mcp"`
			} `yaml:"tools"`
		} `yaml:"spec"`
	}
	if err := yaml.Unmarshal([]byte(files["agents/studio-builder.yaml"]), &agent); err != nil {
		t.Fatal(err)
	}
	if agent.Kind != "Agent" || agent.Metadata.Name != AgentID || agent.Spec.Tools.MCP[0].Server != "studio" {
		t.Fatalf("agent: %+v", agent.Metadata)
	}
	for _, want := range []string{"Project: <id>", `"sourceId": "app"`, "write_app", "read_context", "urn:surfaces:catalog:analytics:v1"} {
		if !strings.Contains(agent.Spec.SystemPrompt, want) {
			t.Errorf("the prompt does not mention %q", want)
		}
	}
}

func TestNoProviderLeavesLoomsOwnModel(t *testing.T) {
	files, _ := Files(Config{ToolsURL: "http://127.0.0.1:1/mcp"})
	if strings.Contains(files["looms.yaml"], "llm:") {
		t.Fatalf("a model was set:\n%s", files["looms.yaml"])
	}
}
