package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// App holds what the page may ask of the desktop. Only these methods are bound, and none of them reads or returns a
// secret.
type App struct {
	ctx      context.Context
	settings Settings
	assets   fs.FS
	render   renderJob
}

func NewApp(settings Settings, assets fs.FS) *App { return &App{settings: settings, assets: assets} }

func (a *App) startup(ctx context.Context) { a.ctx = ctx }

// SaveFile asks where to save a file the page made (a figurine, a still, a video) with the system's own dialog, and
// writes it there. It returns the path written, or "" when the person cancelled.
func (a *App) SaveFile(name string, dataBase64 string) (string, error) {
	data, err := base64.StdEncoding.DecodeString(dataBase64)
	if err != nil {
		return "", fmt.Errorf("the file could not be read: %w", err)
	}
	ext := strings.ToLower(strings.TrimPrefix(filepath.Ext(name), "."))
	options := runtime.SaveDialogOptions{Title: "Save " + name, DefaultFilename: filepath.Base(name), CanCreateDirectories: true}
	if label, ok := fileKinds[ext]; ok {
		options.Filters = []runtime.FileFilter{{DisplayName: label, Pattern: "*." + ext}}
	}
	if home, err := os.UserHomeDir(); err == nil {
		options.DefaultDirectory = home
	}
	path, err := runtime.SaveFileDialog(a.ctx, options)
	if err != nil || path == "" {
		return "", err
	}
	if filepath.Ext(path) == "" && ext != "" {
		path += "." + ext
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return "", fmt.Errorf("could not write %s: %w", path, err)
	}
	return path, nil
}

// ShowInFolder opens the folder holding a saved file in the system's file manager.
func (a *App) ShowInFolder(path string) {
	runtime.BrowserOpenURL(a.ctx, "file://"+filepath.Dir(path))
}

var fileKinds = map[string]string{
	"3mf":  "3MF model (colour)",
	"stl":  "STL model",
	"png":  "PNG image",
	"webm": "WebM video",
	"mp4":  "MP4 video",
}
