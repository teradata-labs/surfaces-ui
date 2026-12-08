// Package app starts Loom Studio's server: the workspace, the tools, the
// window's files and, when asked, a Loom server as the agent. The desktop
// app and studiod both start it; they differ only in what shows the window.
package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/http2"
	"golang.org/x/net/http2/h2c"

	"github.com/teradata-labs/loom-studio/internal/api"
	"github.com/teradata-labs/loom-studio/internal/loom"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/server"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/toolbox"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// TriggerInterval is how often the triggers of every project are looked at.
const TriggerInterval = 5 * time.Second

// Version is this build of Loom Studio.
const Version = "0.1.0-dev"

// Options are what Studio is started with.
type Options struct {
	// Workspace is the folder the projects are kept in.
	Workspace string
	// Addr is the address to listen on; port 0 picks a free one.
	Addr string
	// Window is the built window's files. Nil serves no pages.
	Window fs.FS
	// DevOrigin is another origin allowed to call the server from a browser.
	DevOrigin string
	// RunOnly serves finished apps only: no agent, no tools, no changes.
	RunOnly bool
	// LoomBin is the looms program to start as the agent; LoomURL is a Loom
	// server already running. At most one is used; LoomURL wins.
	LoomBin, LoomURL string
	// Provider and Model choose the model of a Loom server Studio starts.
	Provider, Model string
	// Patterns is a folder of Loom pattern files for the agent; empty leaves Loom's own.
	Patterns string
}

// DefaultWorkspace is where projects are kept when nothing else is said.
func DefaultWorkspace() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "LoomStudio")
}

// Running is a started Studio.
type Running struct {
	// URL is where the window is served.
	URL  string
	done chan error
}

// Wait blocks until the server has stopped, which it does when the context given to Start ends.
func (r *Running) Wait() error { return <-r.done }

// Start starts Studio and returns once it is listening. It stops when ctx ends.
func Start(ctx context.Context, o Options) (*Running, error) {
	addr, runOnly, loomURL, loomBin, workspace, provider, model := &o.Addr, &o.RunOnly, &o.LoomURL, &o.LoomBin, &o.Workspace, &o.Provider, &o.Model
	if !server.LocalOnly(*addr) && !*runOnly {
		return nil, fmt.Errorf("%s is reachable from other machines, and Studio has no sign-in: anyone who reached it could change projects. Listen on 127.0.0.1, or pass --run-only to serve finished apps", *addr)
	}

	// Loom is started in its own folder, so a path relative to where Studio was started would not reach it.
	if abs, err := filepath.Abs(*workspace); err == nil {
		*workspace = abs
	}
	store, err := project.NewStore(*workspace)
	if err != nil {
		return nil, err
	}
	rt := studio.NewRuntime(store, OpenDatabase)
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		return nil, err
	}
	base := "http://" + listener.Addr().String()

	var token string
	if !*runOnly {
		raw := make([]byte, 24)
		if _, err := rand.Read(raw); err != nil {
			return nil, err
		}
		token = hex.EncodeToString(raw)
	}

	// What the window is told about the agent. It changes once Loom has started.
	var mu sync.Mutex
	setup := api.Setup{RunOnly: *runOnly, Version: Version}
	switch {
	case *runOnly:
		setup.LoomProblem = ""
	case *loomURL != "":
		url := strings.TrimRight(*loomURL, "/")
		if id, err := loom.FindAgent(ctx, url); err != nil {
			setup.LoomProblem = err.Error()
		} else {
			setup.LoomURL, setup.LoomAgentID = url, id
		}
	case *loomBin == "":
		setup.LoomProblem = "No agent is set up, so apps cannot be built by conversation yet. Start Studio with --loom-bin (the path of Loom's looms program) or --loom-url."
	default:
		setup.LoomProblem = "The agent is starting."
	}
	current := func() api.Setup {
		mu.Lock()
		defer mu.Unlock()
		return setup
	}

	windowFS := o.Window
	var origins []string
	if o.DevOrigin != "" {
		origins = append(origins, o.DevOrigin)
	}
	// Agent steps go to the Loom server the window is told about, once there is one.
	flows := workflow.NewManager(rt, func() workflow.Agent {
		now := current()
		if now.LoomURL == "" || now.LoomAgentID == "" {
			return nil
		}
		return &loom.Client{BaseURL: now.LoomURL, AgentID: now.LoomAgentID, Model: *model}
	})
	// Schedules and new files start runs for as long as this process runs, a run-only one included.
	go flows.Watch(ctx, TriggerInterval)
	handler := server.New(server.Options{Runtime: rt, Setup: current, Window: windowFS, ToolsToken: token, AllowedOrigins: origins, Version: Version,
		Workflows: flows, Toolbox: toolbox.New(rt, flows)})
	// h2c so a Connect stream and the calls made while it is open share one connection.
	srv := &http.Server{Handler: h2c.NewHandler(handler, &http2.Server{}), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		shut, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = srv.Shutdown(shut)
	}()

	if *loomBin != "" && *loomURL == "" && !*runOnly {
		go func() {
			grpcPort, err1 := loom.FreePort()
			httpPort, err2 := loom.FreePort()
			if err := errors.Join(err1, err2); err != nil {
				mu.Lock()
				setup.LoomProblem = "The agent could not be started: " + err.Error()
				mu.Unlock()
				return
			}
			cfg := loom.Config{Dir: filepath.Join(*workspace, ".loom"), ToolsURL: base + "/mcp", GRPCPort: grpcPort, HTTPPort: httpPort, Provider: *provider, Model: *model}
			if o.Patterns != "" {
				if abs, err := filepath.Abs(o.Patterns); err == nil {
					cfg.PatternsDir = abs
				}
			}
			if err := os.MkdirAll(cfg.Dir, 0o755); err != nil {
				log.Printf("loom: %v", err)
				return
			}
			logFile, err := os.Create(filepath.Join(cfg.Dir, "looms.log"))
			if err != nil {
				log.Printf("loom: %v", err)
				return
			}
			proc, err := loom.Start(ctx, *loomBin, cfg, token, logFile)
			var agentID string
			if err == nil {
				if agentID, err = loom.FindAgent(ctx, cfg.URL()); err != nil {
					proc.Stop()
				}
			}
			mu.Lock()
			if err != nil {
				setup.LoomProblem = "The agent could not be started: " + err.Error()
			} else {
				setup.LoomURL, setup.LoomAgentID, setup.LoomProblem = cfg.URL(), agentID, ""
			}
			mu.Unlock()
			if err != nil {
				log.Printf("loom: %v", err)
				return
			}
			log.Printf("loom: agent %s at %s", loom.AgentID, cfg.URL())
			select {
			case <-ctx.Done():
				proc.Stop()
			case <-proc.Done():
				mu.Lock()
				setup.LoomURL, setup.LoomProblem = "", fmt.Sprintf("The agent stopped (%v). Its output is in %s.", proc.Err(), logFile.Name())
				mu.Unlock()
			}
		}()
	}

	running := &Running{URL: base, done: make(chan error, 1)}
	go func() {
		err := srv.Serve(listener)
		rt.Close()
		if errors.Is(err, http.ErrServerClosed) {
			err = nil
		}
		running.done <- err
	}()
	log.Printf("Loom Studio %s: %s (projects in %s)", Version, base, store.Root())
	return running, nil
}
