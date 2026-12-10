package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	goruntime "runtime"
	"sort"
	"strconv"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// The render script, as the page build copies it from public/blender.
const renderScript = "frontend/page/blender/diorama_render.py"

// BlenderInfo says whether Blender was found, for the page to offer a render or say how to get one.
type BlenderInfo struct {
	Path    string `json:"path"`
	Version string `json:"version"`
	// Where to say Blender is when it was not found.
	SettingsFile string `json:"settingsFile"`
}

// RenderOptions are the choices a person makes in the page. None of them is a path or a command.
type RenderOptions struct {
	// "auto", "cycles" or "eevee".
	Engine string `json:"engine"`
	// Percent of 1920x1080, 10 to 100.
	Percent int `json:"percent"`
	// Render one frame to a PNG instead of the video; -1 for the video.
	Still int `json:"still"`
	// Also save a .blend beside the render, to open in Blender.
	SaveBlend bool `json:"saveBlend"`
}

// RenderProgress is sent to the page as the "diorama:render" event.
type RenderProgress struct {
	Done  int    `json:"done"`
	Total int    `json:"total"`
	Line  string `json:"line,omitempty"`
	State string `json:"state"` // "running", "done", "failed", "cancelled"
	Path  string `json:"path,omitempty"`
}

type renderJob struct {
	mu     sync.Mutex
	cancel context.CancelFunc
}

// FindBlender looks for Blender: DIORAMA_BLENDER, then the PATH, then where the installers put it.
func (a *App) FindBlender() BlenderInfo {
	info := BlenderInfo{SettingsFile: a.settings.EnvFile}
	path := findBlender(a.settings.BlenderPath)
	if path == "" {
		return info
	}
	info.Path = path
	if out, err := exec.Command(path, "--version").Output(); err == nil {
		info.Version = strings.TrimSpace(strings.SplitN(string(out), "\n", 2)[0])
	}
	return info
}

func findBlender(configured string) string {
	if configured != "" {
		if _, err := os.Stat(configured); err == nil {
			return configured
		}
		return ""
	}
	if p, err := exec.LookPath("blender"); err == nil {
		return p
	}
	var candidates []string
	switch goruntime.GOOS {
	case "darwin":
		candidates = []string{"/Applications/Blender.app/Contents/MacOS/Blender"}
		if home, err := os.UserHomeDir(); err == nil {
			candidates = append(candidates, filepath.Join(home, "Applications/Blender.app/Contents/MacOS/Blender"))
		}
	case "windows":
		for _, root := range []string{os.Getenv("ProgramFiles"), os.Getenv("ProgramFiles(x86)")} {
			if root == "" {
				continue
			}
			found, _ := filepath.Glob(filepath.Join(root, "Blender Foundation", "Blender*", "blender.exe"))
			sort.Sort(sort.Reverse(sort.StringSlice(found))) // the newest version first
			candidates = append(candidates, found...)
		}
	default:
		candidates = []string{"/snap/bin/blender", "/usr/bin/blender", "/usr/local/bin/blender", "/var/lib/flatpak/exports/bin/org.blender.Blender"}
	}
	for _, c := range candidates {
		if _, err := os.Stat(c); err == nil {
			return c
		}
	}
	return ""
}

// RenderInBlender asks where to save the render, then runs Blender in the background on the bake the page made,
// sending "diorama:render" events as frames finish. It returns when the render is under way; the events say how it
// ends. One render runs at a time.
func (a *App) RenderInBlender(name string, bakeJSON string, opts RenderOptions) (string, error) {
	blender := findBlender(a.settings.BlenderPath)
	if blender == "" {
		return "", errors.New("Blender was not found")
	}
	script, err := fs.ReadFile(a.assets, renderScript)
	if err != nil {
		return "", errors.New("the render script is not in this build; build the page with `pnpm build:desktop`")
	}
	a.render.mu.Lock()
	busy := a.render.cancel != nil
	a.render.mu.Unlock()
	if busy {
		return "", errors.New("a render is already running")
	}

	ext := "mp4"
	if opts.Still >= 0 {
		ext = "png"
	}
	out, err := a.askWhere(name+"."+ext, ext)
	if err != nil || out == "" {
		return "", err
	}

	work, err := os.MkdirTemp("", "diorama-render-")
	if err != nil {
		return "", err
	}
	bakePath := filepath.Join(work, "story.bake.json")
	scriptPath := filepath.Join(work, "diorama_render.py")
	if err := os.WriteFile(bakePath, []byte(bakeJSON), 0o600); err != nil {
		return "", err
	}
	if err := os.WriteFile(scriptPath, script, 0o600); err != nil {
		return "", err
	}
	args := renderArgs(scriptPath, bakePath, out, opts)

	ctx, cancel := context.WithCancel(context.Background())
	a.render.mu.Lock()
	a.render.cancel = cancel
	a.render.mu.Unlock()
	go func() {
		defer os.RemoveAll(work)
		defer func() {
			a.render.mu.Lock()
			a.render.cancel = nil
			a.render.mu.Unlock()
			cancel()
		}()
		final := runBlender(ctx, blender, args, func(p RenderProgress) { runtime.EventsEmit(a.ctx, "diorama:render", p) })
		if final.State == "done" {
			final.Path = out
		}
		runtime.EventsEmit(a.ctx, "diorama:render", final)
	}()
	return out, nil
}

// CancelRender stops the render that is running, if there is one.
func (a *App) CancelRender() {
	a.render.mu.Lock()
	defer a.render.mu.Unlock()
	if a.render.cancel != nil {
		a.render.cancel()
	}
}

func (a *App) askWhere(name, ext string) (string, error) {
	options := runtime.SaveDialogOptions{Title: "Render to", DefaultFilename: name, CanCreateDirectories: true}
	if label, ok := fileKinds[ext]; ok {
		options.Filters = []runtime.FileFilter{{DisplayName: label, Pattern: "*." + ext}}
	}
	path, err := runtime.SaveFileDialog(a.ctx, options)
	if err != nil || path == "" {
		return "", err
	}
	if filepath.Ext(path) == "" {
		path += "." + ext
	}
	return path, nil
}

// renderArgs builds Blender's command line. Every value is one argument of its own: nothing goes through a shell.
func renderArgs(script, bake, out string, opts RenderOptions) []string {
	engine := opts.Engine
	if engine != "cycles" && engine != "eevee" {
		engine = "auto"
	}
	percent := opts.Percent
	if percent < 10 || percent > 100 {
		percent = 100
	}
	args := []string{"--background", "--factory-startup", "--python", script, "--", bake, "--out", out, "--engine", engine, "--percent", strconv.Itoa(percent)}
	if opts.Still >= 0 {
		args = append(args, "--still", strconv.Itoa(opts.Still))
	}
	if opts.SaveBlend {
		args = append(args, "--save-blend", strings.TrimSuffix(out, filepath.Ext(out))+".blend")
	}
	return args
}

// runBlender runs Blender and turns the script's "DIORAMA progress <done> <total>" lines into progress.
func runBlender(ctx context.Context, blender string, args []string, progress func(RenderProgress)) RenderProgress {
	cmd := exec.CommandContext(ctx, blender, args...)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return RenderProgress{State: "failed", Line: err.Error()}
	}
	cmd.Stderr = cmd.Stdout
	if err := cmd.Start(); err != nil {
		return RenderProgress{State: "failed", Line: fmt.Sprintf("Blender did not start: %v", err)}
	}
	last := RenderProgress{State: "running"}
	var tail []string
	scanner := bufio.NewScanner(stdout)
	scanner.Buffer(make([]byte, 64*1024), 1024*1024)
	for scanner.Scan() {
		line := scanner.Text()
		tail = append(tail, line)
		if len(tail) > 12 {
			tail = tail[1:]
		}
		if !strings.HasPrefix(line, "DIORAMA ") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) == 4 && fields[1] == "progress" {
			last.Done, _ = strconv.Atoi(fields[2])
			last.Total, _ = strconv.Atoi(fields[3])
			last.Line = ""
		} else {
			last.Line = strings.TrimPrefix(line, "DIORAMA ")
		}
		progress(last)
	}
	err = cmd.Wait()
	switch {
	case ctx.Err() != nil:
		return RenderProgress{State: "cancelled", Done: last.Done, Total: last.Total}
	case err != nil:
		return RenderProgress{State: "failed", Done: last.Done, Total: last.Total, Line: strings.Join(tail, "\n")}
	}
	return RenderProgress{State: "done", Done: last.Done, Total: last.Total}
}
