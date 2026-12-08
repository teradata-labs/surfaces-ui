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
	"os"
	"os/signal"
	"path/filepath"
	"syscall"

	loomstudio "github.com/teradata-labs/loom-studio"
	"github.com/teradata-labs/loom-studio/internal/app"
	"github.com/teradata-labs/loom-studio/internal/handover"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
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
	flag.Parse()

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
	if self, err := os.Executable(); err == nil {
		o.Studiod = self
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	running, err := app.Start(ctx, o)
	if err != nil {
		return err
	}
	return running.Wait()
}
