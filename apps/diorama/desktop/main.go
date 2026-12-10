// Diorama on the desktop: the same page as the web app, in the system's web view (WebView2 on Windows, WKWebView on
// macOS, WebKitGTK on Linux), with the Claude key held here and native save dialogs.
package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

// The page, built into frontend/page by `pnpm --filter @surfaces-ui/diorama build:desktop` (wails build runs it).
//
//go:embed all:frontend/page
var assets embed.FS

func main() {
	settings := LoadSettings()
	app := NewApp(settings, assets)
	// The live feed: harnesses post to it on a local port; the page reads it.
	feed := NewFeedRelay()
	feedURL := ListenFeed(settings.FeedAddr, feed)
	err := wails.Run(&options.App{
		Title:     "Diorama",
		Width:     1440,
		Height:    900,
		MinWidth:  900,
		MinHeight: 600,
		AssetServer: &assetserver.Options{
			Assets:  assets,
			Handler: NewAPI(settings, feed, feedURL),
		},
		OnStartup: app.startup,
		Bind:      []interface{}{app},
		Mac: &mac.Options{
			About: &mac.AboutInfo{Title: "Diorama", Message: "Prompt to stylised 3D short stories and printable figurines. Built on Surfaces UI."},
		},
		Windows: &windows.Options{},
		Linux:   &linux.Options{ProgramName: "Diorama", WebviewGpuPolicy: linux.WebviewGpuPolicyOnDemand},
	})
	if err != nil {
		log.Fatal(err)
	}
}
