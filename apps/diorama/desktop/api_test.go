package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAgentsSaysWhereTheKeyGoesWithoutOne(t *testing.T) {
	api := NewAPI(Settings{OllamaURL: "http://127.0.0.1:1", EnvFile: "/x/diorama/env"}, nil, "")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, httptest.NewRequest("GET", "/api/diorama/agents", nil))
	var body map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	if body["claude"] != nil || body["keyFile"] != "/x/diorama/env" || body["desktop"] != true {
		t.Fatalf("unexpected %v", body)
	}
	// Without a key there is no route to Anthropic at all.
	rec = httptest.NewRecorder()
	api.ServeHTTP(rec, httptest.NewRequest("POST", "/api/anthropic/v1/messages", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestClaudeIsForwardedWithTheKeyAddedHere(t *testing.T) {
	var seen *http.Request
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r
		w.Header().Set("Content-Type", "text/event-stream")
		flusher := w.(http.Flusher)
		_, _ = io.WriteString(w, "event: one\n\n")
		flusher.Flush()
		time.Sleep(150 * time.Millisecond)
		_, _ = io.WriteString(w, "event: two\n\n")
	}))
	defer upstream.Close()
	api := httptest.NewServer(NewAPI(Settings{AnthropicKey: "sk-test", AnthropicModel: "m", AnthropicURL: upstream.URL, OllamaURL: "http://127.0.0.1:1"}, nil, ""))
	defer api.Close()

	req, _ := http.NewRequest("POST", api.URL+"/api/anthropic/v1/messages?beta=true", strings.NewReader("{}"))
	req.Header.Set("X-Api-Key", "from-the-page")
	req.Header.Set("Authorization", "Bearer from-the-page")
	req.Header.Set("Origin", "wails://wails")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	// The first event arrives before the upstream has finished: the reply streams.
	start := time.Now()
	buf := make([]byte, 64)
	n, _ := res.Body.Read(buf)
	if !strings.Contains(string(buf[:n]), "one") || time.Since(start) > 120*time.Millisecond {
		t.Fatalf("first event not streamed: %q after %v", buf[:n], time.Since(start))
	}
	rest, _ := io.ReadAll(res.Body)
	if !strings.Contains(string(rest), "two") {
		t.Fatalf("missing second event: %q", rest)
	}
	if seen.URL.Path != "/v1/messages" || seen.URL.RawQuery != "beta=true" {
		t.Fatalf("wrong path %s?%s", seen.URL.Path, seen.URL.RawQuery)
	}
	if seen.Header.Get("X-Api-Key") != "sk-test" || seen.Header.Get("Authorization") != "" || seen.Header.Get("Origin") != "" {
		t.Fatalf("headers not rewritten: %v", seen.Header)
	}

	agents, _ := http.Get(api.URL + "/api/diorama/agents")
	raw, _ := io.ReadAll(agents.Body)
	if strings.Contains(string(raw), "sk-test") || !strings.Contains(string(raw), `"model":"m"`) {
		t.Fatalf("agents must name the model and never the key: %s", raw)
	}
}

func TestSettingsReadTheEnvFileWhenTheEnvironmentHasNothing(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", dir)
	t.Setenv("HOME", dir)
	t.Setenv("ANTHROPIC_API_KEY", "")
	t.Setenv("ANTHROPIC_MODEL", "")
	settings := LoadSettings()
	_ = os.MkdirAll(filepath.Dir(settings.EnvFile), 0o700)
	_ = os.WriteFile(settings.EnvFile, []byte("# Diorama\nexport ANTHROPIC_API_KEY=\"sk-file\"\nANTHROPIC_MODEL=claude-opus-5-5\n"), 0o600)
	settings = LoadSettings()
	if settings.AnthropicKey != "sk-file" || settings.AnthropicModel != "claude-opus-5-5" {
		t.Fatalf("got %+v", settings)
	}
	t.Setenv("ANTHROPIC_API_KEY", "sk-env")
	if LoadSettings().AnthropicKey != "sk-env" {
		t.Fatal("the environment comes first")
	}
}
