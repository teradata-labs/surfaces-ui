// Package handover writes a project as a folder that runs on its own: the
// project, the programs that serve it and the few files a person needs to
// start it somewhere else. It is how a project is left with a customer.
//
// Nothing secret is written. The folder names the environment variables the
// project needs; their values are set where it runs.
package handover

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"

	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// PasswordEnv is the environment variable that holds the password people sign in with.
const PasswordEnv = "LOOM_STUDIO_PASSWORD"

// AddrEnv is the environment variable the start script reads the address to listen on from.
const AddrEnv = "LOOM_STUDIO_ADDR"

// Options say what goes into the folder.
type Options struct {
	// Directory is the folder to write; empty picks one beside the workspace.
	Directory string
	// Studiod is the studiod program to put in the folder; empty leaves it for the person to add.
	Studiod string
	// Looms is Loom's server program, the agent; empty leaves the agent out.
	Looms string
	// Provider and Model are what the agent is started with.
	Provider, Model string
}

// Result is what was written.
type Result struct {
	Directory string
	// Files are the paths written, relative to Directory, with what each is.
	Files []string
	// Notes are what the person handing the folder over still has to do.
	Notes []string
}

// left out of the copy: the builder's conversation with the agent, and files half written.
func skipped(name string) bool {
	return name == project.ConversationFile || strings.HasSuffix(name, ".tmp") || strings.HasPrefix(name, ".fetched-")
}

var plainWord = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:/-]*$`)

// Export writes project id as a folder that runs on its own. The project's
// database is closed first so its file is whole; it opens again on next use.
func Export(ctx context.Context, rt *studio.Runtime, id string, o Options) (*Result, error) {
	dir, err := rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	manifest, err := rt.Store.Get(id)
	if err != nil {
		return nil, err
	}
	root := rt.Store.Root()
	target := o.Directory
	if target == "" {
		target = filepath.Join(filepath.Dir(root), "handover-"+id)
	}
	if target, err = filepath.Abs(target); err != nil {
		return nil, err
	}
	if rel, err := filepath.Rel(root, target); err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return nil, fmt.Errorf("%s is inside the workspace; choose a folder outside it", target)
	}
	if entries, err := os.ReadDir(target); err == nil && len(entries) > 0 {
		return nil, fmt.Errorf("%s already has files in it; choose a folder that is empty or not there yet", target)
	} else if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	for name, value := range map[string]string{"provider": o.Provider, "model": o.Model} {
		if value != "" && !plainWord.MatchString(value) {
			return nil, fmt.Errorf("the %s %q cannot be written into a start script", name, value)
		}
	}
	connections, err := rt.Connections(id)
	if err != nil {
		return nil, err
	}

	if err := os.MkdirAll(target, 0o755); err != nil {
		return nil, err
	}
	out := &Result{Directory: target}
	wrote := func(path, what string) { out.Files = append(out.Files, path+": "+what) }

	// Recorded before the copy, so the trail that is handed over says where it came from.
	what := "with the agent"
	if o.Looms == "" {
		what = "without an agent"
	}
	rt.Audit(ctx, id, "project.handed-over", filepath.Base(target), "Written as a folder that runs on its own, "+what, "")
	rt.Forget(id)
	count, err := copyTree(ctx, dir, filepath.Join(target, "workspace", id))
	if err != nil {
		return nil, fmt.Errorf("the project could not be copied: %w", err)
	}
	wrote(filepath.ToSlash(filepath.Join("workspace", id)), fmt.Sprintf("the project (%d files): its app, workflow, database, notes, runs and audit trail", count))

	platform := runtime.GOOS + "/" + runtime.GOARCH
	programs := false
	if o.Studiod != "" {
		if err := copyFile(o.Studiod, filepath.Join(target, "bin", "studiod"), 0o755); err != nil {
			return nil, fmt.Errorf("the studiod program could not be copied: %w", err)
		}
		wrote("bin/studiod", "the program that serves the project, built for "+platform)
		programs = true
	} else {
		out.Notes = append(out.Notes, "Put the studiod program for the machine this will run on in bin/studiod; this Studio had none to copy.")
	}
	agent := o.Looms != ""
	if agent {
		if err := copyFile(o.Looms, filepath.Join(target, "bin", "looms"), 0o755); err != nil {
			return nil, fmt.Errorf("Loom's server program could not be copied: %w", err)
		}
		wrote("bin/looms", "Loom's server, the agent, built for "+platform)
		programs = true
	}
	if programs {
		out.Notes = append(out.Notes, "The programs in bin/ were built for "+platform+". On another kind of machine, replace them with builds for it.")
	}

	// The variables the project needs, by name. Values are set where it runs.
	type variable struct{ name, what string }
	variables := []variable{{PasswordEnv, "the password people sign in with; needed to listen on anything but this machine"}}
	if agent {
		if o.Provider != "" {
			variables = append(variables, variable{"LOOM_LLM_" + strings.ToUpper(strings.NewReplacer("-", "_", ".", "_").Replace(o.Provider)) + "_API_KEY", "the key of the model provider " + o.Provider + ", if it uses one"})
		} else {
			out.Notes = append(out.Notes, "No model provider was named, so Loom uses its own settings; set them where this runs.")
		}
	}
	seen := map[string]bool{}
	for _, c := range connections {
		if c.Secret != "" && !seen[c.Secret] {
			seen[c.Secret] = true
			variables = append(variables, variable{c.Secret, "for the connection " + c.Name + " (" + c.Kind + ")"})
		}
		if c.URL != "" && (strings.Contains(c.URL, "localhost") || strings.Contains(c.URL, "127.0.0.1")) {
			out.Notes = append(out.Notes, "The connection "+c.Name+" points at this machine; where the folder runs it has to point at something reachable from there.")
		}
	}
	sort.SliceStable(variables[1:], func(i, j int) bool { return variables[1+i].name < variables[1+j].name })

	var env strings.Builder
	env.WriteString("# The environment variables this project reads, by name. Set them where it runs:\n# in the service manager, the container platform or the shell. Do not keep their\n# values in this folder.\n\n")
	fmt.Fprintf(&env, "# %s: the address to listen on. Leave it out to listen on this machine only (127.0.0.1:5240).\n%s=\n\n", AddrEnv, AddrEnv)
	for _, v := range variables {
		fmt.Fprintf(&env, "# %s\n%s=\n\n", v.what, v.name)
	}
	if err := os.WriteFile(filepath.Join(target, "env.example"), []byte(env.String()), 0o644); err != nil {
		return nil, err
	}
	wrote("env.example", "the names of the environment variables to set; no values")

	var start strings.Builder
	fmt.Fprintf(&start, "#!/bin/sh\n# Starts %s. Set the variables env.example names first.\nset -eu\nhere=$(cd \"$(dirname \"$0\")\" && pwd)\nexec \"$here/bin/studiod\" \\\n  --workspace \"$here/workspace\" --project %s \\\n  --addr \"${%s:-127.0.0.1:5240}\"", oneLine(manifest.Title), id, AddrEnv)
	if agent {
		start.WriteString(" \\\n  --loom-bin \"$here/bin/looms\"")
		if o.Provider != "" {
			start.WriteString(" --provider " + o.Provider)
		}
		if o.Model != "" {
			start.WriteString(" --model " + o.Model)
		}
	}
	start.WriteString("\n")
	if err := os.WriteFile(filepath.Join(target, "start.sh"), []byte(start.String()), 0o755); err != nil {
		return nil, err
	}
	wrote("start.sh", "starts it")

	container := "# Not tested. bin/ must hold Linux programs for the image's architecture.\n" +
		"FROM debian:bookworm-slim\n" +
		"RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*\n" +
		"WORKDIR /srv/app\nCOPY . .\n" +
		"# The project changes as it is used: keep the workspace on a volume.\nVOLUME /srv/app/workspace\n" +
		"ENV " + AddrEnv + "=0.0.0.0:5240\nEXPOSE 5240\nCMD [\"./start.sh\"]\n"
	if err := os.WriteFile(filepath.Join(target, "Dockerfile"), []byte(container), 0o644); err != nil {
		return nil, err
	}
	wrote("Dockerfile", "a container image for it; not tested")

	var readme strings.Builder
	fmt.Fprintf(&readme, "# %s\n\n", oneLine(manifest.Title))
	if d := oneLine(manifest.Description); d != "" {
		readme.WriteString(d + "\n\n")
	}
	readme.WriteString("This folder is a Loom Studio project that runs on its own: the app, its workflow, its database, its notes and its audit trail, with the programs that serve them.")
	if agent {
		readme.WriteString(" It comes with the agent, so the people who use it can ask for the workflow and the app to be changed.\n\n")
	} else {
		readme.WriteString(" It comes without an agent: people run the workflow, answer what it asks and use the app, and nothing changes them.\n\n")
	}
	readme.WriteString("## Start it\n\n1. Set the environment variables `env.example` names. The file holds names only; keep the values out of this folder.\n2. Run `./start.sh` and open http://127.0.0.1:5240.\n\n")
	readme.WriteString("## Let other people reach it\n\nSet `" + AddrEnv + "` to an address other machines can reach (for example `0.0.0.0:5240`) and `" + PasswordEnv + "` to a password. People then sign in with their own name and that password; the name is what the audit trail records. There is one password for everyone, and the server speaks plain HTTP: put it behind something that adds TLS, and do not expose it to the internet as it is.\n\n")
	readme.WriteString("## What is in it\n\n")
	for _, f := range out.Files {
		readme.WriteString("- `" + strings.Replace(f, ": ", "`: ", 1) + "\n")
	}
	readme.WriteString("- `README.md`: this file\n\n")
	if len(connections) > 0 {
		readme.WriteString("## Connections\n\n")
		for _, c := range connections {
			line := "- `" + c.Name + "` (" + c.Kind + ")"
			if c.Secret != "" {
				line += ", reads `" + c.Secret + "`"
			}
			readme.WriteString(line + "\n")
		}
		readme.WriteString("\n")
	}
	readme.WriteString("## Know before you rely on it\n\n")
	readme.WriteString("- The database holds whatever the project held when the folder was written, test data included. Look before handing it on.\n")
	readme.WriteString("- Schedules and alerts work only while the program runs.\n")
	readme.WriteString("- The folder is the project. Back up `workspace/`, and stop the program before copying it.\n")
	for _, n := range out.Notes {
		readme.WriteString("- " + n + "\n")
	}
	if err := os.WriteFile(filepath.Join(target, "README.md"), []byte(readme.String()), 0o644); err != nil {
		return nil, err
	}
	wrote("README.md", "how to start it and what to know")

	return out, nil
}

func oneLine(text string) string { return strings.Join(strings.Fields(text), " ") }

// copyTree copies the regular files and folders under from; links and anything else are left out.
func copyTree(ctx context.Context, from, to string) (int, error) {
	count := 0
	err := filepath.WalkDir(from, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		rel, err := filepath.Rel(from, path)
		if err != nil {
			return err
		}
		dest := filepath.Join(to, rel)
		switch {
		case d.IsDir():
			return os.MkdirAll(dest, 0o755)
		case !d.Type().IsRegular() || skipped(d.Name()):
			return nil
		}
		count++
		return copyFile(path, dest, 0o644)
	})
	return count, err
}

func copyFile(from, to string, mode os.FileMode) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	out, err := os.OpenFile(to, os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}
