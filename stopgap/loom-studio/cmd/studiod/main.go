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

	"github.com/teradata-labs/loom-studio/internal/app"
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
	flag.StringVar(&o.Addr, "addr", "127.0.0.1:5240", "address to listen on")
	flag.StringVar(&window, "window", "", "folder of the built window (frontend/dist); empty serves no pages")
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
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	running, err := app.Start(ctx, o)
	if err != nil {
		return err
	}
	return running.Wait()
}
