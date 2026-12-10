package main

import (
	"bufio"
	"encoding/json"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Settings is what the desktop app reads at start: where Claude and Ollama are, and the key. The key comes from the
// environment or from the settings file, never from the page, and is never sent to it.
type Settings struct {
	AnthropicKey   string
	AnthropicModel string
	AnthropicURL   string
	OllamaURL      string
	// Blender, when DIORAMA_BLENDER names it; otherwise it is looked for where installers put it.
	BlenderPath string
	// The file a person can put ANTHROPIC_API_KEY in, so the app finds it when started from a desktop launcher that
	// does not have their shell's environment.
	EnvFile string
}

// LoadSettings reads the environment first, then the settings file for anything the environment does not set.
func LoadSettings() Settings {
	s := Settings{AnthropicURL: "https://api.anthropic.com", OllamaURL: "http://127.0.0.1:11434", AnthropicModel: "claude-sonnet-5-5"}
	if dir, err := os.UserConfigDir(); err == nil {
		s.EnvFile = filepath.Join(dir, "diorama", "env")
	}
	file := readEnvFile(s.EnvFile)
	get := func(name string) string {
		if v := strings.TrimSpace(os.Getenv(name)); v != "" {
			return v
		}
		return file[name]
	}
	s.AnthropicKey = get("ANTHROPIC_API_KEY")
	if v := get("ANTHROPIC_MODEL"); v != "" {
		s.AnthropicModel = v
	}
	if v := get("DIORAMA_OLLAMA_URL"); v != "" {
		s.OllamaURL = v
	}
	s.BlenderPath = get("DIORAMA_BLENDER")
	return s
}

// readEnvFile reads NAME=value lines; blank lines and lines starting with # are skipped.
func readEnvFile(path string) map[string]string {
	out := map[string]string{}
	if path == "" {
		return out
	}
	f, err := os.Open(path)
	if err != nil {
		return out
	}
	defer f.Close()
	scan := bufio.NewScanner(f)
	for scan.Scan() {
		line := strings.TrimSpace(scan.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		name, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		out[strings.TrimSpace(strings.TrimPrefix(name, "export "))] = strings.Trim(strings.TrimSpace(value), `"'`)
	}
	return out
}

// NewAPI serves the routes the page calls that are not files: the same ones the Vite dev server serves while
// developing, so the page is the same in a browser and on the desktop.
//
//	GET  /api/diorama/agents   which directors there are (a model name, never the key)
//	*    /api/anthropic/...    forwarded to Anthropic with the key added here
//	*    /api/ollama/...       forwarded to a local Ollama
func NewAPI(s Settings) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/diorama/agents", func(w http.ResponseWriter, r *http.Request) {
		body := map[string]any{"ollama": ollamaModels(s.OllamaURL), "desktop": true}
		if s.AnthropicKey != "" {
			body["claude"] = map[string]string{"model": s.AnthropicModel}
		} else if s.EnvFile != "" {
			body["keyFile"] = s.EnvFile
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(body)
	})
	if s.AnthropicKey != "" {
		mux.Handle("/api/anthropic/", forward(s.AnthropicURL, "/api/anthropic", func(r *http.Request) {
			// Whatever the page sent, the key is this app's own.
			r.Header.Del("Authorization")
			r.Header.Del("Anthropic-Dangerous-Direct-Browser-Access")
			r.Header.Del("Origin")
			r.Header.Del("Referer")
			r.Header.Set("X-Api-Key", s.AnthropicKey)
		}))
	}
	mux.Handle("/api/ollama/", forward(s.OllamaURL, "/api/ollama", func(r *http.Request) {
		r.Header.Del("Origin")
		r.Header.Del("Referer")
	}))
	return mux
}

// forward is a reverse proxy that strips a prefix and flushes as it reads, so streamed replies arrive as they are written.
func forward(target, prefix string, edit func(*http.Request)) http.Handler {
	to, err := url.Parse(target)
	if err != nil {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			http.Error(w, "bad upstream address", http.StatusBadGateway)
		})
	}
	proxy := &httputil.ReverseProxy{
		Rewrite: func(p *httputil.ProxyRequest) {
			p.SetURL(to)
			p.Out.URL.Path = strings.TrimSuffix(to.Path, "/") + strings.TrimPrefix(p.In.URL.Path, prefix)
			p.Out.URL.RawPath = ""
			p.Out.Host = to.Host
			edit(p.Out)
		},
		FlushInterval: -1,
	}
	return proxy
}

func ollamaModels(base string) []string {
	client := http.Client{Timeout: 800 * time.Millisecond}
	res, err := client.Get(strings.TrimSuffix(base, "/") + "/api/tags")
	names := []string{}
	if err != nil {
		return names
	}
	defer res.Body.Close()
	var body struct {
		Models []struct {
			Name string `json:"name"`
		} `json:"models"`
	}
	if res.StatusCode == http.StatusOK && json.NewDecoder(res.Body).Decode(&body) == nil {
		for _, m := range body.Models {
			names = append(names, m.Name)
		}
	}
	return names
}
