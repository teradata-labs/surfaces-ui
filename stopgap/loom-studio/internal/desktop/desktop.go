// Package desktop shows Loom Studio in a window of its own, with Wails. The
// window is the system's web view opened on Studio's local server, the same
// pages a browser gets from studiod, so nothing is drawn differently here.
package desktop

import (
	"context"
	"fmt"
	"html"
	"net/http"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

// Page is what the window loads first: it goes straight to Studio's local
// server. The address is only known once the server is listening, so the
// page is written then.
func Page(url string) string {
	safe := html.EscapeString(url)
	return fmt.Sprintf(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Loom Studio</title><meta http-equiv="refresh" content="0;url=%s"></head><body><p>Opening <a href="%s">Loom Studio</a>.</p></body></html>`, safe, safe)
}

// Run opens the window on url and returns when it is closed. onClose is
// called as it closes, to stop the server.
func Run(url string, onClose func()) error {
	page := []byte(Page(url))
	return wails.Run(&options.App{
		Title:     "Loom Studio",
		Width:     1440,
		Height:    900,
		MinWidth:  720,
		MinHeight: 480,
		AssetServer: &assetserver.Options{Handler: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(page)
		})},
		OnShutdown: func(context.Context) {
			if onClose != nil {
				onClose()
			}
		},
	})
}
