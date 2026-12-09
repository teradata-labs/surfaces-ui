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
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/http2"
	"golang.org/x/net/http2/h2c"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/api"
	"github.com/teradata-labs/loom-studio/internal/handover"
	"github.com/teradata-labs/loom-studio/internal/loom"
	"github.com/teradata-labs/loom-studio/internal/plugins"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/server"
	"github.com/teradata-labs/loom-studio/internal/services"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/toolbox"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// TriggerInterval is how often the triggers of every project are looked at.
const TriggerInterval = 5 * time.Second

// MinPassword is the shortest password Studio lets people sign in with.
const MinPassword = 12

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
	// Project makes Studio serve this one project and nothing else: a project that was handed over.
	Project string
	// Password makes Studio ask each person for a name and this password. Without it Studio listens on this machine only.
	Password string
	// Programs is a folder of studiod and looms programs for other kinds of machine, for handing a project
	// over to one: studiod-<os>-<arch> and looms-<os>-<arch>, .exe for windows.
	Programs string
	// Studiod is the studiod program a handed-over folder is given; empty leaves it for the person to add.
	Studiod string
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
	if !server.LocalOnly(*addr) && !*runOnly && o.Password == "" {
		return nil, fmt.Errorf("%s is reachable from other machines, and nobody is asked to sign in: anyone who reached it could change projects. Listen on 127.0.0.1, set %s to a password people sign in with, or pass --run-only to serve finished apps", *addr, handover.PasswordEnv)
	}
	if o.Password != "" && len(o.Password) < MinPassword {
		return nil, fmt.Errorf("the password in %s is shorter than %d characters", handover.PasswordEnv, MinPassword)
	}

	// Loom is started in its own folder, so a path relative to where Studio was started would not reach it.
	if abs, err := filepath.Abs(*workspace); err == nil {
		*workspace = abs
	}
	store, err := project.NewStore(*workspace)
	if err != nil {
		return nil, err
	}
	if o.Project != "" {
		if err := store.Only(o.Project); err != nil {
			return nil, fmt.Errorf("--project: %w (looked in %s)", err, store.Root())
		}
	}
	rt := studio.NewRuntime(store, OpenDatabase)
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		return nil, err
	}
	base := "http://" + listener.Addr().String()
	// Where this machine reaches the server: the agent's tools are called here. A listener on every
	// address is reached on the loopback one, which is also the only host name the tools answer to.
	local := base
	if tcp, ok := listener.Addr().(*net.TCPAddr); ok && (tcp.IP == nil || tcp.IP.IsUnspecified()) {
		local = "http://" + net.JoinHostPort("127.0.0.1", strconv.Itoa(tcp.Port))
	}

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
	setup := api.Setup{RunOnly: *runOnly, Version: Version, SignIn: o.Password != ""}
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
	// The project's own programs. Those that were running when Studio last stopped start again, if still approved.
	sup := services.New(rt)
	flows.SetServices(sup)
	go sup.Resume(ctx)
	// Schedules and new files start runs for as long as this process runs, a run-only one included.
	go flows.Watch(ctx, TriggerInterval)
	export := func(ctx context.Context, id string, how api.ExportOptions) (*handover.Result, error) {
		directory, withoutAgent := how.Directory, how.WithoutAgent
		runs, err := flows.Runs(id)
		if err != nil {
			return nil, err
		}
		for _, r := range runs {
			if s := r.GetState(); s == studiov1.RunState_RUN_STATE_RUNNING || s == studiov1.RunState_RUN_STATE_WAITING {
				return nil, fmt.Errorf("run %d has not ended; let it end or cancel it, then hand the project over", r.GetNumber())
			}
		}
		target := how.Target
		if target == "" {
			target = handover.Host()
		}
		serviceNotes, err := sup.Prepare(ctx, id, target)
		if err != nil {
			return nil, err
		}
		opts := handover.Options{Directory: directory, Studiod: o.Studiod, Provider: *provider, Model: *model, Single: how.Single, Target: how.Target, Programs: o.Programs}
		if !withoutAgent {
			opts.Looms = *loomBin
		}
		res, err := handover.Export(ctx, rt, id, opts)
		if err == nil {
			res.Notes = append(res.Notes, serviceNotes...)
		}
		if err == nil && !withoutAgent && *loomBin == "" {
			res.Notes = append(res.Notes, "This Studio was not started with Loom's server program, so the folder has no agent. Add bin/looms and the --loom-bin line to start.sh, or start Studio with --loom-bin and hand it over again.")
		}
		return res, err
	}
	// What an engineer brings to a project. A folder is a source only for the person at this machine.
	brought := plugins.New(rt)
	brought.SetLocal(func() bool { return o.Password == "" })
	box := toolbox.New(rt, flows)
	box.SetPlugins(brought)
	handler := server.New(server.Options{Runtime: rt, Setup: current, Window: windowFS, ToolsToken: token, AllowedOrigins: origins, Version: Version,
		Workflows: flows, Toolbox: box, Export: export, Password: o.Password, Services: sup, Plugins: brought})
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
			cfg := loom.Config{Dir: filepath.Join(*workspace, ".loom"), ToolsURL: local + "/mcp", GRPCPort: grpcPort, HTTPPort: httpPort, Provider: *provider, Model: *model}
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
		sup.Close()
		rt.Close()
		if errors.Is(err, http.ErrServerClosed) {
			err = nil
		}
		running.done <- err
	}()
	log.Printf("Loom Studio %s: %s (projects in %s)", Version, base, store.Root())
	return running, nil
}
