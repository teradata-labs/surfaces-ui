// loom-studio is the desktop app: Studio's server on this machine and a
// window on it. Build it with the Wails tags for the platform (see README).
package main

import (
	"context"
	"io/fs"
	"log"
	"os"

	loomstudio "github.com/teradata-labs/loom-studio"
	"github.com/teradata-labs/loom-studio/internal/app"
	"github.com/teradata-labs/loom-studio/internal/desktop"
)

func main() {
	window, err := fs.Sub(loomstudio.Window, "frontend/dist")
	if err != nil {
		log.Fatal(err)
	}
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	workspace := os.Getenv("LOOM_STUDIO_WORKSPACE")
	if workspace == "" {
		workspace = app.DefaultWorkspace()
	}
	running, err := app.Start(ctx, app.Options{
		Workspace: workspace,
		Addr:      "127.0.0.1:0",
		Window:    window,
		LoomBin:   os.Getenv("LOOM_STUDIO_LOOMS"),
		LoomURL:   os.Getenv("LOOM_STUDIO_LOOM_URL"),
		Provider:  os.Getenv("LOOM_STUDIO_PROVIDER"),
		Model:     os.Getenv("LOOM_STUDIO_MODEL"),
	})
	if err != nil {
		log.Fatal(err)
	}
	if err := desktop.Run(running.URL, stop); err != nil {
		log.Fatal(err)
	}
	stop()
	_ = running.Wait()
}
