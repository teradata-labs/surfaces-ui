// Package server is Studio's one HTTP server: the window's files, the API
// the window calls, the Surfaces UI services of each project, and the tools
// an agent reaches over MCP. It listens on this machine only unless told otherwise.
package server

import (
	"crypto/subtle"
	"errors"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"connectrpc.com/connect"

	"github.com/teradata-labs/loom-studio/gen/studio/v1/studiov1connect"
	"github.com/teradata-labs/loom-studio/internal/api"
	"github.com/teradata-labs/loom-studio/internal/operations"
	"github.com/teradata-labs/loom-studio/internal/plugins"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/services"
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
	// Services runs the programs a project keeps beside its app; nil leaves them out.
	Services *services.Supervisor
	// Plugins is the skills, recipes and MCP servers a project carries; nil leaves them out.
	Plugins *plugins.Manager
	// Export writes a project out as a folder that runs on its own; nil leaves that out.
	Export api.Export
	// Password, when set, makes every call but the tools' ask for a sign-in:
	// any name with this password. The name is who the work is recorded
	// under. It is what lets Studio listen beyond this machine.
	Password string
}

// New builds the handler.
// HealthPath answers "ok" to anyone, signed in or not.
const HealthPath = "/healthz"

func New(opts Options) http.Handler {
	mux := http.NewServeMux()

	service := api.New(opts.Runtime, opts.Setup)
	service.SetExport(opts.Export)
	service.SetServices(opts.Services)
	service.SetPlugins(opts.Plugins)
	path, handler := studiov1connect.NewStudioServiceHandler(service)
	mux.Handle(path, handler)
	if opts.Workflows != nil && opts.Toolbox != nil {
		flows := api.NewWorkflows(opts.Runtime, opts.Workflows, opts.Toolbox, opts.Setup)
		path, handler = studiov1connect.NewWorkflowServiceHandler(flows)
		mux.Handle(path, handler)
		path, handler = studiov1connect.NewToolboxServiceHandler(flows)
		mux.Handle(path, handler)
	}

	ops := operations.New(opts.Runtime, api.Person).Mount()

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
		// What a page of the app may change. It is the app in use, so a run-only process serves it too.
		if strings.HasPrefix(sub, ops.Path) {
			r2 := r.Clone(operations.WithProject(r.Context(), id))
			r2.URL.Path = sub
			r2.URL.RawPath = ""
			ops.Handler.ServeHTTP(w, r2)
			return
		}
		// A page of the app calling one of the project's own services: /p/<project>/services/<name>/...
		if after, ok := strings.CutPrefix(sub, "/services/"); ok && opts.Services != nil {
			name, path, _ := strings.Cut(after, "/")
			r2 := r.Clone(r.Context())
			r2.URL.Path = "/" + path
			r2.URL.RawPath = ""
			opts.Services.Proxy(id, name).ServeHTTP(w, r2)
			return
		}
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
		mcp := tools.Handler(opts.Runtime, tools.Options{Version: opts.Version, Workflows: opts.Workflows, Toolbox: opts.Toolbox, Services: opts.Services, Plugins: opts.Plugins})
		mux.Handle("/mcp", bearer(opts.ToolsToken, mcp))
	}

	if opts.Window != nil {
		mux.Handle("/", http.FileServerFS(opts.Window))
	}
	// What a platform asks to learn whether the process is up. It says nothing else, so it asks for no sign-in.
	health := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == HealthPath && (r.Method == http.MethodGet || r.Method == http.MethodHead) {
				w.Header().Set("Content-Type", "text/plain; charset=utf-8")
				w.Header().Set("Cache-Control", "no-store")
				_, _ = io.WriteString(w, "ok\n")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
	if opts.Password == "" {
		return health(guard(opts.AllowedOrigins, mux))
	}
	// Signed-in people reach the agent through this server, since Loom listens on this machine only.
	mux.Handle(LoomPath+"/", http.StripPrefix(LoomPath, loomProxy(opts.Setup)))
	return health(guard(opts.AllowedOrigins, signIn(opts.Password, mux)))
}

// LoomPath is where a server that asks for a sign-in passes calls on to Loom's HTTP gateway.
const LoomPath = api.LoomPath

// loomProxy passes a call on to the Loom server in use at the time.
func loomProxy(setup func() api.Setup) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		target, err := url.Parse(setup().LoomURL)
		if err != nil || target.Host == "" {
			http.Error(w, "the agent is not running", http.StatusServiceUnavailable)
			return
		}
		proxy := &httputil.ReverseProxy{
			Rewrite: func(pr *httputil.ProxyRequest) {
				pr.SetURL(target)
				// Loom has no use for the person's password.
				pr.Out.Header.Del("Authorization")
			},
			// A reply is a stream of events: pass each on as it comes.
			FlushInterval: -1,
		}
		proxy.ServeHTTP(w, r)
	})
}

// MaxName is the longest name a person can sign in with.
const MaxName = 80

// signIn asks for a name and the password on every call but the tools',
// which have their token. The name becomes who the work is recorded under.
func signIn(password string, next http.Handler) http.Handler {
	want := []byte(password)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/mcp" {
			next.ServeHTTP(w, r)
			return
		}
		name, given, ok := r.BasicAuth()
		name = strings.Join(strings.Fields(name), " ")
		if !ok || subtle.ConstantTimeCompare([]byte(given), want) != 1 || !validName(name) {
			if ok {
				// A wrong guess costs time.
				select {
				case <-time.After(500 * time.Millisecond):
				case <-r.Context().Done():
				}
			}
			w.Header().Set("WWW-Authenticate", `Basic realm="Loom Studio: your name and the password", charset="UTF-8"`)
			http.Error(w, "sign in with your name and this Studio's password", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r.WithContext(studio.WithPerson(r.Context(), name)))
	})
}

func validName(name string) bool {
	if name == "" || len(name) > MaxName || !utf8.ValidString(name) {
		return false
	}
	for _, r := range name {
		if !unicode.IsPrint(r) {
			return false
		}
	}
	// The agent and Studio itself are not people.
	lower := strings.ToLower(name)
	return lower != "agent" && lower != "studio"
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
