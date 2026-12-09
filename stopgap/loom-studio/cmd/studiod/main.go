// studiod is Loom Studio without a window of its own: the same server the
// desktop app runs, reached from a browser. It is how Studio is developed
// and tested, and with --run-only it is how a finished project is served.
package main

import (
	"context"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"syscall"
	"time"

	loomstudio "github.com/teradata-labs/loom-studio"
	"github.com/teradata-labs/loom-studio/internal/app"
	"github.com/teradata-labs/loom-studio/internal/bundle"
	"github.com/teradata-labs/loom-studio/internal/handover"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/server"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

// healthy asks the Studio on this machine whether it is up, at the port it was told to listen on.
func healthy() error {
	port := "5240"
	if p := os.Getenv("PORT"); p != "" {
		port = p
	}
	if addr := os.Getenv(handover.AddrEnv); addr != "" {
		if _, p, err := net.SplitHostPort(addr); err == nil {
			port = p
		}
	}
	client := &http.Client{Timeout: 4 * time.Second}
	res, err := client.Get("http://127.0.0.1:" + port + server.HealthPath)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("it answered %d", res.StatusCode)
	}
	return nil
}

func run() error {
	var o app.Options
	var window string
	flag.StringVar(&o.Workspace, "workspace", app.DefaultWorkspace(), "folder the projects are kept in")
	flag.StringVar(&o.Addr, "addr", "127.0.0.1:5240", "address to listen on; one other machines can reach needs "+handover.PasswordEnv+" set to a password people sign in with")
	flag.StringVar(&window, "window", "", "folder of the built window (frontend/dist); empty serves the window built into this program")
	flag.StringVar(&o.Project, "project", "", "serve this one project of the workspace and nothing else, as a handed-over folder does")
	flag.StringVar(&o.DevOrigin, "dev-origin", "", "another origin allowed to call this server from a browser, e.g. http://localhost:5230 for the window's dev server")
	flag.BoolVar(&o.RunOnly, "run-only", false, "serve finished apps only: no agent, no tools, no changes")
	flag.StringVar(&o.LoomBin, "loom-bin", os.Getenv("LOOM_STUDIO_LOOMS"), "path of the Loom server program (looms) to start as the agent")
	flag.StringVar(&o.LoomURL, "loom-url", os.Getenv("LOOM_STUDIO_LOOM_URL"), "HTTP gateway of a Loom server that is already running, instead of starting one")
	flag.StringVar(&o.Patterns, "patterns", os.Getenv("LOOM_STUDIO_PATTERNS"), "folder of Loom pattern files for the agent, e.g. a Loom checkout's patterns folder with its Teradata libraries; empty leaves Loom's own")
	flag.StringVar(&o.Provider, "provider", "", "model provider for a Loom server Studio starts, e.g. anthropic; empty leaves Loom's own setting")
	flag.StringVar(&o.Model, "model", "", "model for a Loom server Studio starts")
	flag.StringVar(&o.Programs, "programs", os.Getenv("LOOM_STUDIO_PROGRAMS"), "folder of studiod-<os>-<arch> and looms-<os>-<arch> programs, for handing a project over to another kind of machine")
	healthcheck := flag.Bool("healthcheck", false, "ask the Studio running on this machine whether it is up, and exit 0 when it is; for a container's health check")
	open := flag.Bool("open", false, "open the window in the browser once it is served")
	flag.Parse()
	if *healthcheck {
		return healthy()
	}
	given := map[string]bool{}
	flag.Visit(func(f *flag.Flag) { given[f.Name] = true })

	// A program that was handed over carries its project inside it. It unpacks it beside itself, once, and
	// serves that one project; what is said on the command line still wins.
	self, selfErr := os.Executable()
	if selfErr == nil {
		inside, err := bundle.Open(self)
		if err != nil {
			return err
		}
		if inside != nil {
			defer inside.Close()
			m := inside.Manifest
			if !given["workspace"] {
				o.Workspace = filepath.Join(filepath.Dir(self), m.Project+"-data")
			}
			if err := os.MkdirAll(o.Workspace, 0o755); err != nil {
				return err
			}
			looms, err := inside.Unpack(o.Workspace, project.ValidID)
			if err != nil {
				return fmt.Errorf("the project inside this program could not be unpacked into %s: %w", o.Workspace, err)
			}
			if !given["project"] {
				o.Project = m.Project
			}
			if !given["loom-bin"] && !given["loom-url"] {
				o.LoomBin, o.LoomURL = looms, ""
			}
			if !given["provider"] {
				o.Provider = m.Provider
			}
			if !given["model"] {
				o.Model = m.Model
			}
			if !given["addr"] {
				if addr := os.Getenv(handover.AddrEnv); addr != "" {
					o.Addr = addr
				}
			}
			if !given["open"] {
				*open = true
			}
		}
	}

	if window != "" {
		if _, err := os.Stat(filepath.Join(window, "index.html")); err != nil {
			return fmt.Errorf("%s has no index.html; build the window first (cd frontend && pnpm build)", window)
		}
		var dir fs.FS = os.DirFS(window)
		o.Window = dir
	} else if built, err := fs.Sub(loomstudio.Window, "frontend/dist"); err == nil {
		o.Window = built
	}
	// The password is read from the environment and never taken as a flag, where other processes could read it.
	o.Password = os.Getenv(handover.PasswordEnv)
	if selfErr == nil {
		o.Studiod = self
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	running, err := app.Start(ctx, o)
	if err != nil {
		return err
	}
	if *open {
		// Only a window on this machine is opened; one that is served to others has no screen here to open it on.
		if local := localURL(running.URL); local != "" {
			if err := openBrowser(local); err != nil {
				log.Printf("open %s in a browser (it could not be opened for you: %v)", local, err)
			}
		}
	}
	return running.Wait()
}

// localURL is where this machine reaches the window: an address that listens everywhere is reached on the loopback one.
func localURL(served string) string {
	u, err := url.Parse(served)
	if err != nil {
		return ""
	}
	if ip := net.ParseIP(u.Hostname()); ip != nil && ip.IsUnspecified() {
		u.Host = net.JoinHostPort("127.0.0.1", u.Port())
	}
	return u.String()
}

// openBrowser asks the desktop to open an address.
func openBrowser(address string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", address)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", address)
	default:
		cmd = exec.Command("xdg-open", address)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
