// Package server is Studio's one HTTP server: the window's files, the API
// the window calls, the Surfaces UI services of each project, and the tools
// an agent reaches over MCP. It listens on this machine only unless told otherwise.
package server

import (
	"crypto/subtle"
	"errors"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"strings"

	"connectrpc.com/connect"

	"github.com/teradata-labs/loom-studio/gen/studio/v1/studiov1connect"
	"github.com/teradata-labs/loom-studio/internal/api"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/toolbox"
	"github.com/teradata-labs/loom-studio/internal/tools"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// Options configure the server.
type Options struct {
	Runtime *studio.Runtime
	Setup   func() api.Setup
	// Window is the built window (frontend/dist). Nil serves no pages.
	Window fs.FS
	// ToolsToken is what an agent must send as a Bearer token to use the
	// tools. Empty turns the tools off.
	ToolsToken string
	// Workflows and Toolbox are the project's repeatable work and the recipes; nil leaves their services and tools out.
	Workflows *workflow.Manager
	Toolbox   *toolbox.Toolbox
	// AllowedOrigins are origins other than the server's own that may call
	// it from a browser, e.g. the window's dev server.
	AllowedOrigins []string
	Version        string
}

// New builds the handler.
func New(opts Options) http.Handler {
	mux := http.NewServeMux()

	path, handler := studiov1connect.NewStudioServiceHandler(api.New(opts.Runtime, opts.Setup))
	mux.Handle(path, handler)
	if opts.Workflows != nil && opts.Toolbox != nil {
		flows := api.NewWorkflows(opts.Runtime, opts.Workflows, opts.Toolbox, opts.Setup)
		path, handler = studiov1connect.NewWorkflowServiceHandler(flows)
		mux.Handle(path, handler)
		path, handler = studiov1connect.NewToolboxServiceHandler(flows)
		mux.Handle(path, handler)
	}

	// /p/<project>/surfaces.v1.QueryService/Execute and the rest: one project's database.
	mux.HandleFunc("/p/", func(w http.ResponseWriter, r *http.Request) {
		rest := strings.TrimPrefix(r.URL.Path, "/p/")
		id, sub, ok := strings.Cut(rest, "/")
		if !ok || !project.ValidID(id) {
			http.NotFound(w, r)
			return
		}
		p, err := opts.Runtime.Project(id)
		if err != nil {
			if errors.Is(err, project.ErrNotFound) {
				http.NotFound(w, r)
				return
			}
			connectError(w, connect.CodeUnavailable, err.Error())
			return
		}
		sub = "/" + sub
		for _, m := range p.DB.Mounts() {
			if strings.HasPrefix(sub, m.Path) {
				r2 := r.Clone(r.Context())
				r2.URL.Path = sub
				r2.URL.RawPath = ""
				m.Handler.ServeHTTP(w, r2)
				return
			}
		}
		http.NotFound(w, r)
	})

	if opts.ToolsToken != "" && !opts.Setup().RunOnly {
		mcp := tools.Handler(opts.Runtime, tools.Options{Version: opts.Version, Workflows: opts.Workflows, Toolbox: opts.Toolbox})
		mux.Handle("/mcp", bearer(opts.ToolsToken, mcp))
	}

	if opts.Window != nil {
		mux.Handle("/", http.FileServerFS(opts.Window))
	}
	return guard(opts.AllowedOrigins, mux)
}

// bearer lets a request through only with the token.
func bearer(token string, next http.Handler) http.Handler {
	want := []byte("Bearer " + token)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), want) != 1 {
			w.Header().Set("WWW-Authenticate", "Bearer")
			http.Error(w, "the tools need Studio's token", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// guard keeps other web pages out. A request a browser sends from another
// site carries that site's Origin; it is refused unless the origin is the
// server's own or one that was allowed. A request with no Origin (the Go
// process's own calls, an agent, curl) passes; the tools have their token.
func guard(allowed []string, next http.Handler) http.Handler {
	allow := map[string]bool{}
	for _, origin := range allowed {
		allow[strings.TrimRight(origin, "/")] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && !sameOrigin(origin, r.Host) {
			if !allow[origin] {
				http.Error(w, "this origin may not call Studio", http.StatusForbidden)
				return
			}
			h := w.Header()
			h.Set("Access-Control-Allow-Origin", origin)
			h.Add("Vary", "Origin")
			h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			h.Set("Access-Control-Allow-Headers", "Content-Type, Connect-Protocol-Version, Connect-Timeout-Ms, X-User-Agent")
			h.Set("Access-Control-Expose-Headers", "Connect-Content-Encoding, Connect-Accept-Encoding")
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func sameOrigin(origin, host string) bool {
	u, err := url.Parse(origin)
	return err == nil && u.Host == host
}

// LocalOnly reports whether addr listens on this machine only.
func LocalOnly(addr string) bool {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return false
	}
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func connectError(w http.ResponseWriter, code connect.Code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusServiceUnavailable)
	_, _ = w.Write([]byte(`{"code":"` + code.String() + `","message":` + quote(message) + `}`))
}

func quote(s string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, r := range s {
		switch r {
		case '"', '\\':
			b.WriteByte('\\')
			b.WriteRune(r)
		case '\n':
			b.WriteString(`\n`)
		default:
			if r >= 0x20 {
				b.WriteRune(r)
			}
		}
	}
	b.WriteByte('"')
	return b.String()
}
