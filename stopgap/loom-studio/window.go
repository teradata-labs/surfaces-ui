// Package loomstudio holds the built window, so the desktop app carries it.
package loomstudio

import "embed"

// Window is frontend/dist as `pnpm build` writes it. Build the window
// before the desktop app (cd frontend && pnpm build).
//
//go:embed all:frontend/dist
var Window embed.FS
