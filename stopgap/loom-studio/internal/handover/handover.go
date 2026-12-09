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

	"github.com/teradata-labs/loom-studio/internal/bundle"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/services"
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
	// Single writes one program with the project inside it, in place of a folder of parts.
	Single bool
	// Target is the kind of machine it will run on, as os/arch (linux/amd64, darwin/arm64, windows/amd64);
	// empty is this machine's.
	Target string
	// Programs is a folder of programs for other kinds of machine, named studiod-<os>-<arch> and
	// looms-<os>-<arch> (.exe for windows). Studiod and Looms are used for this machine's own kind.
	Programs string
}

// Host is this machine's kind, as os/arch.
func Host() string { return runtime.GOOS + "/" + runtime.GOARCH }

var targetPattern = regexp.MustCompile(`^(linux|darwin|windows)/(amd64|arm64)$`)

// programFor is the program `name` for a kind of machine in the programs folder, or empty when it is not there.
func programFor(folder, name, target string) string {
	if folder == "" {
		return ""
	}
	path := filepath.Join(folder, name+"-"+strings.Replace(target, "/", "-", 1))
	if strings.HasPrefix(target, "windows/") {
		path += ".exe"
	}
	if info, err := os.Stat(path); err != nil || !info.Mode().IsRegular() {
		return ""
	}
	return path
}

// Result is what was written.
type Result struct {
	Directory string
	// Files are the paths written, relative to Directory, with what each is.
	Files []string
	// Notes are what the person handing the folder over still has to do.
	Notes []string
}

// skipFor says which files are left out of the copy, by their path under the project with forward slashes:
// the builder's conversation with the agent, files half written, and what Studio built from a service's code
// other than the program for the kind of machine the project goes to. A Python service's libraries are
// installed again where it runs.
func skipFor(target string) func(path string) bool {
	keep := strings.Replace(target, "/", "-", 1) + "/"
	return func(path string) bool {
		name := path[strings.LastIndex(path, "/")+1:]
		if name == project.ConversationFile || strings.HasSuffix(name, ".tmp") || strings.HasPrefix(name, ".fetched-") {
			return true
		}
		if _, built, ok := strings.Cut(path, "/"+services.StateDir+"/build/"); ok && strings.HasPrefix(path, project.ServicesDir+"/") {
			return !strings.HasPrefix(built, keep)
		}
		return false
	}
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

	// The programs for the kind of machine it will run on.
	platform := o.Target
	if platform == "" {
		platform = Host()
	}
	if !targetPattern.MatchString(platform) {
		return nil, fmt.Errorf("%q is not a kind of machine this can be written for: linux, darwin or windows, on amd64 or arm64, as linux/amd64", platform)
	}
	windows := strings.HasPrefix(platform, "windows/")
	exe := ""
	if windows {
		exe = ".exe"
	}
	if platform != Host() {
		wantAgent := o.Looms != ""
		o.Studiod, o.Looms = programFor(o.Programs, "studiod", platform), ""
		if wantAgent {
			if o.Looms = programFor(o.Programs, "looms", platform); o.Looms == "" {
				return nil, fmt.Errorf("there is no Loom server for %s: put looms-%s%s in the programs folder (--programs), or hand it over without the agent", platform, strings.Replace(platform, "/", "-", 1), exe)
			}
		}
	}
	if o.Single && o.Studiod == "" {
		return nil, fmt.Errorf("there is no studiod program for %s to put the project in: put studiod-%s%s in the programs folder (--programs), or write a folder", platform, strings.Replace(platform, "/", "-", 1), exe)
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
	shape := "a folder that runs on its own"
	if o.Single {
		shape = "one program for " + platform
	}
	rt.Audit(ctx, id, "project.handed-over", filepath.Base(target), "Written as "+shape+", "+what, "")
	rt.Forget(id)
	agent := o.Looms != ""
	single := id + exe
	if o.Single {
		m := bundle.Manifest{Project: id, Title: oneLine(manifest.Title), Agent: agent, Provider: o.Provider, Model: o.Model, Target: platform}
		count, err := bundle.Create(o.Studiod, filepath.Join(target, single), m, dir, skipFor(platform), o.Looms)
		if err != nil {
			return nil, fmt.Errorf("the program could not be written: %w", err)
		}
		inside := "the program that serves it"
		if agent {
			inside += " and Loom's server, the agent"
		}
		wrote(single, fmt.Sprintf("one program for %s with the project inside it (%d files: its app, workflow, database, notes, runs and audit trail), %s", platform, count, inside))
		out.Notes = append(out.Notes, "It runs on "+platform+" only. For another kind of machine, hand it over again for that kind.")
		if strings.HasPrefix(platform, "darwin/") {
			out.Notes = append(out.Notes, "macOS may refuse a program that is not signed. Signing it has not been tried.")
		}
	} else {
		count, err := copyTree(ctx, dir, filepath.Join(target, "workspace", id), skipFor(platform))
		if err != nil {
			return nil, fmt.Errorf("the project could not be copied: %w", err)
		}
		wrote(filepath.ToSlash(filepath.Join("workspace", id)), fmt.Sprintf("the project (%d files): its app, workflow, database, notes, runs and audit trail", count))
		programs := false
		if o.Studiod != "" {
			if err := copyFile(o.Studiod, filepath.Join(target, "bin", "studiod"+exe), 0o755); err != nil {
				return nil, fmt.Errorf("the studiod program could not be copied: %w", err)
			}
			wrote("bin/studiod"+exe, "the program that serves the project, built for "+platform)
			programs = true
		} else {
			out.Notes = append(out.Notes, "Put the studiod program for "+platform+" in bin/studiod"+exe+"; this Studio had none to copy.")
		}
		if agent {
			if err := copyFile(o.Looms, filepath.Join(target, "bin", "looms"+exe), 0o755); err != nil {
				return nil, fmt.Errorf("Loom's server program could not be copied: %w", err)
			}
			wrote("bin/looms"+exe, "Loom's server, the agent, built for "+platform)
			programs = true
		}
		if programs {
			out.Notes = append(out.Notes, "The programs in bin/ were built for "+platform+". On another kind of machine, replace them with builds for it.")
		}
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
		for _, name := range c.Env {
			if !seen[name] {
				seen[name] = true
				variables = append(variables, variable{name, "for the MCP server " + c.Name})
			}
		}
		if c.Command != "" {
			out.Notes = append(out.Notes, "The MCP server "+c.Name+" is the program "+c.Command+"; it is not in the folder and has to be installed where the folder runs.")
		}
		if c.URL != "" && (strings.Contains(c.URL, "localhost") || strings.Contains(c.URL, "127.0.0.1")) {
			out.Notes = append(out.Notes, "The connection "+c.Name+" points at this machine; where the folder runs it has to point at something reachable from there.")
		}
	}
	// What the project's own services read.
	python := false
	if list, err := services.List(dir); err == nil {
		for _, info := range list {
			python = python || info.Language == "python"
			for _, name := range info.Env {
				if !seen[name] {
					seen[name] = true
					variables = append(variables, variable{name, "for the service " + info.Name})
				}
			}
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

	startName := "start.sh"
	if !o.Single {
		args := fmt.Sprintf("--project %s", id)
		if agent {
			if o.Provider != "" {
				args += " --provider " + o.Provider
			}
			if o.Model != "" {
				args += " --model " + o.Model
			}
		}
		startArgs := args
		var start string
		if windows {
			startName = "start.cmd"
			start = fmt.Sprintf("@echo off\r\nrem Starts %s. Set the variables env.example names first.\r\nif \"%%%s%%\"==\"\" set %s=127.0.0.1:5240\r\n\"%%~dp0bin\\studiod.exe\" --workspace \"%%~dp0workspace\" --addr %%%s%% %s", oneLine(manifest.Title), AddrEnv, AddrEnv, AddrEnv, args)
			if agent {
				start += " --loom-bin \"%~dp0bin\\looms.exe\""
			}
			start += "\r\n"
		} else {
			start = fmt.Sprintf("#!/bin/sh\n# Starts %s. Set the variables env.example names first.\nset -eu\nhere=$(cd \"$(dirname \"$0\")\" && pwd)\nexec \"$here/bin/studiod\" \\\n  --workspace \"$here/workspace\" --addr \"${%s:-127.0.0.1:5240}\" \\\n  %s", oneLine(manifest.Title), AddrEnv, args)
			if agent {
				start += " --loom-bin \"$here/bin/looms\""
			}
			start += "\n"
		}
		if err := os.WriteFile(filepath.Join(target, startName), []byte(start), 0o755); err != nil {
			return nil, err
		}
		wrote(startName, "starts it")

		if strings.HasPrefix(platform, "linux/") {
			names := make([]string, len(variables))
			for i, v := range variables {
				names[i] = v.name
			}
			files := containerFiles(id, oneLine(manifest.Title), strings.TrimPrefix(startArgs, "--project "+id), agent, python, names)
			for _, f := range files {
				if err := os.WriteFile(filepath.Join(target, f.name), []byte(f.text), f.mode); err != nil {
					return nil, err
				}
				wrote(f.name, f.what)
			}
			out.Notes = append(out.Notes, "As a container it runs as one instance with a disk that is kept: DEPLOY.md says what a platform must give it.")
		}
	}

	var readme strings.Builder
	fmt.Fprintf(&readme, "# %s\n\n", oneLine(manifest.Title))
	if d := oneLine(manifest.Description); d != "" {
		readme.WriteString(d + "\n\n")
	}
	if o.Single {
		readme.WriteString("`" + single + "` is a Loom Studio project that runs on its own: one program with the app, its workflow, its database, its notes and its audit trail inside it.")
	} else {
		readme.WriteString("This folder is a Loom Studio project that runs on its own: the app, its workflow, its database, its notes and its audit trail, with the programs that serve them.")
	}
	if agent {
		readme.WriteString(" It comes with the agent, so the people who use it can ask for the workflow and the app to be changed.\n\n")
	} else {
		readme.WriteString(" It comes without an agent: people run the workflow, answer what it asks and use the app, and nothing changes them.\n\n")
	}
	if o.Single {
		readme.WriteString("## Start it\n\n1. Set the environment variables `env.example` names. The file holds names only; keep the values out of this folder.\n2. Run `" + single + "`. It opens http://127.0.0.1:5240 in the browser.\n\nThe first time it runs it unpacks the project into `" + id + "-data` beside itself. From then on that folder is the project: what people enter and change is kept there, and the program never writes over it. Keep the two together, and back the folder up.\n\n")
	} else {
		readme.WriteString("## Start it\n\n1. Set the environment variables `env.example` names. The file holds names only; keep the values out of this folder.\n2. Run `" + startName + "` and open http://127.0.0.1:5240.\n\n")
	}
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
			if c.Command != "" {
				line += ", runs the program `" + c.Command + "`, which has to be installed on this machine"
			}
			readme.WriteString(line + "\n")
		}
		readme.WriteString("\n")
	}
	readme.WriteString("## Know before you rely on it\n\n")
	readme.WriteString("- The database holds whatever the project held when the folder was written, test data included. Look before handing it on.\n")
	readme.WriteString("- Schedules and alerts work only while the program runs.\n")
	if !o.Single {
		readme.WriteString("- The folder is the project. Back up `workspace/`, and stop the program before copying it.\n")
	}
	for _, n := range out.Notes {
		readme.WriteString("- " + n + "\n")
	}
	if err := os.WriteFile(filepath.Join(target, "README.md"), []byte(readme.String()), 0o644); err != nil {
		return nil, err
	}
	wrote("README.md", "how to start it and what to know")

	return out, nil
}

type containerFile struct {
	name, what, text string
	mode             os.FileMode
}

// ContainerData is where a container keeps the project: the path a platform mounts a kept disk at.
const ContainerData = "/data"

// containerFiles are what makes the folder a container image and says how to run it somewhere. The image
// holds the project as it was handed over; the first start copies it to the disk at /data, and from then on
// the disk is the project, so a new image never writes over what people entered.
func containerFiles(id, title, args string, agent, python bool, variables []string) []containerFile {
	packages := "ca-certificates libstdc++6"
	if python {
		packages += " python3 python3-venv"
	}
	image := "# " + title + " as a container image. Build it in this folder: docker build -t " + id + " .\n" +
		"# bin/ holds Linux programs built on a machine with a C library as new as this image's.\n" +
		"FROM debian:trixie-slim\n" +
		"RUN apt-get update && apt-get install -y --no-install-recommends " + packages + " && rm -rf /var/lib/apt/lists/* \\\n" +
		" && useradd --system --uid 10001 --home-dir " + ContainerData + " studio && mkdir -p " + ContainerData + " && chown studio " + ContainerData + "\n" +
		"WORKDIR /srv/app\n" +
		"COPY --chown=studio bin ./bin\nCOPY --chown=studio workspace ./seed\nCOPY --chown=studio container-start.sh ./\n" +
		"USER studio\n" +
		"# The project changes as it is used. Mount a disk that is kept here; without one, what people enter is lost when the container is replaced.\n" +
		"VOLUME " + ContainerData + "\n" +
		"ENV HOME=" + ContainerData + "\nEXPOSE 5240\n" +
		"HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD [\"/srv/app/bin/studiod\", \"--healthcheck\"]\n" +
		"CMD [\"/srv/app/container-start.sh\"]\n"

	start := "#!/bin/sh\n# Starts " + title + " in a container.\nset -eu\n" +
		"data=${LOOM_STUDIO_DATA:-" + ContainerData + "}\n" +
		"if [ ! -w \"$data\" ]; then\n  echo \"$data cannot be written to by user $(id -u). Mount a disk there that this user may write to.\" >&2\n  exit 1\nfi\n" +
		"# The first start puts the project on the disk. After that the disk is the project and is left alone.\n" +
		"if [ ! -d \"$data/" + id + "\" ]; then\n  rm -rf \"$data/." + id + ".incoming\"\n  cp -R /srv/app/seed/" + id + " \"$data/." + id + ".incoming\"\n  mv \"$data/." + id + ".incoming\" \"$data/" + id + "\"\nfi\n" +
		"# A platform that names the port does so in PORT.\n" +
		"exec /srv/app/bin/studiod --workspace \"$data\" --addr \"${" + AddrEnv + ":-0.0.0.0:${PORT:-5240}}\" --project " + id + args
	if agent {
		start += " --loom-bin /srv/app/bin/looms"
	}
	start += "\n"

	var compose strings.Builder
	compose.WriteString("# " + title + " on one machine with Docker: docker compose up -d --build\n# Set the variables in the shell or in a file named .env beside this one (keep that file out of version control).\nservices:\n  app:\n    build: .\n    restart: unless-stopped\n    ports:\n      - \"${LOOM_STUDIO_PORT:-5240}:5240\"\n    environment:\n")
	for _, name := range variables {
		if name == PasswordEnv {
			fmt.Fprintf(&compose, "      %s: ${%s:?set a password of 12 characters or more that people sign in with}\n", name, name)
		} else {
			fmt.Fprintf(&compose, "      %s: ${%s:-}\n", name, name)
		}
	}
	compose.WriteString("    volumes:\n      - data:" + ContainerData + "\nvolumes:\n  data:\n")

	var deploy strings.Builder
	deploy.WriteString("# Running " + title + " as a container\n\n")
	deploy.WriteString("The folder builds into one container image. The image holds the programs and the project as it was handed over; the project then lives on a disk mounted at `" + ContainerData + "`.\n\n")
	deploy.WriteString("## What it needs from wherever it runs\n\n")
	deploy.WriteString("- **One instance, always the same one.** The project is a database file and its schedules run inside the process. Two instances would each have their own copy. Turn off scaling to more than one and scaling to zero.\n")
	deploy.WriteString("- **A disk that is kept**, mounted at `" + ContainerData + "` and writable by user 10001. Without it everything people enter is lost when the container is replaced. An object store mounted as a folder is not a disk for this purpose.\n")
	deploy.WriteString("- **TLS in front of it.** The container speaks plain HTTP on port 5240 (or the port in `PORT`, when the platform sets it). People sign in with their own name and one shared password, which is only safe over HTTPS.\n")
	deploy.WriteString("- **The environment variables**, set as the platform's secrets, never in the image:\n")
	for _, name := range variables {
		deploy.WriteString("  - `" + name + "`\n")
	}
	deploy.WriteString("- **A health check** on `GET /healthz`, which answers `ok` without a sign-in.\n")
	if agent {
		deploy.WriteString("- **A way out to the model provider** over HTTPS, for the agent.\n")
	}
	if python {
		deploy.WriteString("- **A way out to the Python package index** on the first start, when the Python service's libraries are installed onto the disk.\n")
	}
	deploy.WriteString("\nMemory: 1 GB is enough for a small project; the database works in memory, so give it more for more data.\n\n")
	deploy.WriteString("## On one machine with Docker\n\nThis is the path that has been run.\n\n```sh\nexport " + PasswordEnv + "='a password of 12 characters or more'\ndocker compose up -d --build\n```\n\nIt listens on port 5240. Put a reverse proxy that adds TLS in front (Caddy, nginx, or the cloud's load balancer) before anyone reaches it from outside. The project is in the volume `data`: back it up with `docker run --rm -v <folder>_data:/data -v \"$PWD\":/backup debian:trixie-slim tar czf /backup/project.tgz -C /data .`\n\n")
	deploy.WriteString("## On a cloud platform\n\nNone of these has been tried with this folder. Each runs a container image, so the list above is what to check against.\n\n")
	deploy.WriteString("- **A virtual machine** (AWS EC2, Azure VM, Google Compute Engine): install Docker and use the compose file. The machine's disk is the kept disk. This is the closest to what has been run.\n")
	deploy.WriteString("- **Fly.io**: one machine with a volume mounted at `" + ContainerData + "`, `internal_port` 5240, and automatic stop turned off.\n")
	deploy.WriteString("- **Azure Container Apps**: minimum and maximum replicas 1, an Azure Files share mounted at `" + ContainerData + "`. A database file on a network share is slower and locks differently than on a local disk; try it with the customer's data before relying on it.\n")
	deploy.WriteString("- **AWS ECS on Fargate**: one task, an EFS volume mounted at `" + ContainerData + "` with user 10001, behind a load balancer with a certificate. The same caution about a network share applies. App Runner has no kept disk and does not fit.\n")
	deploy.WriteString("- **Google Cloud Run**: it scales to zero and to many, and its volumes are object storage or network shares, so it fits only a project nobody writes to. Prefer a Compute Engine machine.\n")
	deploy.WriteString("- **Kubernetes**: a StatefulSet with one replica, a volume claim mounted at `" + ContainerData + "`, `fsGroup: 10001`, the variables from a Secret, and an Ingress with TLS.\n\n")
	deploy.WriteString("## A new version of the project\n\nThe disk wins: a new image does not replace the project on the disk. To put a changed project in place, back the disk up, remove the folder `" + id + "` from it, and start the new image; what people entered since the hand over is then gone unless the new project was made from it.\n")

	ignore := "start.sh\nstart.cmd\nenv.example\n.env\nREADME.md\nDEPLOY.md\ncompose.yaml\n"
	return []containerFile{
		{"Dockerfile", "a container image of it", image, 0o644},
		{"container-start.sh", "what the container runs: puts the project on its disk the first time, then starts it", start, 0o755},
		{".dockerignore", "what stays out of the image", ignore, 0o644},
		{"compose.yaml", "runs it on one machine with Docker", compose.String(), 0o644},
		{"DEPLOY.md", "what it needs from a cloud platform, and what has and has not been tried", deploy.String(), 0o644},
	}
}

func oneLine(text string) string { return strings.Join(strings.Fields(text), " ") }

// copyTree copies the regular files and folders under from; links and anything else are left out.
func copyTree(ctx context.Context, from, to string, skipped func(path string) bool) (int, error) {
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
		case !d.Type().IsRegular() || skipped(filepath.ToSlash(rel)):
			return nil
		}
		count++
		mode := os.FileMode(0o644)
		if info, err := d.Info(); err == nil && info.Mode()&0o100 != 0 {
			mode = 0o755
		}
		return copyFile(path, dest, mode)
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
