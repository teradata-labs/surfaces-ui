// Package services runs a project's own small programs: Go first, Python
// where a library needs it. An agent writes one into the project folder; a
// person reads the code and approves it; only then is it built and run, as a
// process of its own that Studio starts, stops and calls. A workflow step
// hands it rows and keeps what it answers.
//
// The approval is of the code as it was shown: a digest of the files, the
// language and the names of the environment variables it is given. Code
// that changed since is not approved, and what is not approved never runs.
//
// A service runs as the person who runs Studio, with their rights on the
// machine. Studio gives it none of its own environment but what the service
// declares by name; it does not otherwise confine it. That is why a person
// reads it first.
package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/teradata-labs/loom-studio/internal/digest"
	"github.com/teradata-labs/loom-studio/internal/project"
)

// The limits of a service's code.
const (
	MaxServices  = 20
	MaxFiles     = 40
	MaxFileBytes = 256 << 10
	MaxEnv       = 20
	// DefinitionFile describes the service; StateDir holds what Studio keeps about it and is never code.
	DefinitionFile = "service.json"
	StateDir       = ".studio"
)

// Definition is what a service is, apart from its code.
type Definition struct {
	Name string `json:"name"`
	// Language is go or python.
	Language    string `json:"language"`
	Description string `json:"description"`
	// Env are the NAMES of the environment variables the service is given. It gets no others of Studio's.
	Env []string `json:"env,omitempty"`
}

// File is one file of a service's code.
type File struct {
	Path string `json:"path"`
	Text string `json:"text"`
}

// Approval is a person's yes to a service's code as it was.
type Approval struct {
	Digest string `json:"digest"`
	By     string `json:"by"`
	At     string `json:"at"`
}

// Info is a service as it stands.
type Info struct {
	Definition
	Files    []File
	Digest   string
	Approval *Approval
	// Approved is true when the approval is of the code as it is now.
	Approved bool
}

var (
	namePattern = regexp.MustCompile(`^[a-z][a-z0-9-]{0,40}$`)
	envPattern  = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,62}$`)
	partPattern = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.-]{0,80}$`)
	// kept from a service: variables that would hand it Studio's own secrets or change how it is run.
	reservedEnv = regexp.MustCompile(`^(PORT|PATH|HOME|DATA_DIR|LOOM_.*|PYTHON.*|GO.*|LD_.*|DYLD_.*)$`)
)

// ValidName reports whether name can name a service.
func ValidName(name string) bool { return namePattern.MatchString(name) }

func root(projectDir string) string { return filepath.Join(projectDir, project.ServicesDir) }

// Dir is a service's folder.
func Dir(projectDir, name string) (string, error) {
	if !ValidName(name) {
		return "", fmt.Errorf("%q is not a service name: lower case letters, digits and hyphens, starting with a letter", name)
	}
	return filepath.Join(root(projectDir), name), nil
}

// Problems is everything wrong with a service as written, in plain words.
func Problems(d Definition, files []File) []string {
	var out []string
	if !ValidName(d.Name) {
		out = append(out, "the name must be lower case letters, digits and hyphens, starting with a letter")
	}
	if d.Language != "go" && d.Language != "python" {
		out = append(out, "`language` must be go or python")
	}
	if strings.TrimSpace(d.Description) == "" {
		out = append(out, "it needs a description: what it does, for the person who is asked to approve it")
	}
	if len(d.Env) > MaxEnv {
		out = append(out, fmt.Sprintf("it asks for %d environment variables; %d at most", len(d.Env), MaxEnv))
	}
	for _, name := range d.Env {
		switch {
		case !envPattern.MatchString(name):
			out = append(out, fmt.Sprintf("%q is not the name of an environment variable; give names, never values", name))
		case reservedEnv.MatchString(strings.ToUpper(name)):
			out = append(out, fmt.Sprintf("the environment variable %s is not one a service can be given", name))
		}
	}
	if len(files) == 0 {
		out = append(out, "it has no files")
	}
	if len(files) > MaxFiles {
		out = append(out, fmt.Sprintf("it has %d files; %d at most", len(files), MaxFiles))
	}
	seen := map[string]bool{}
	for _, f := range files {
		parts := strings.Split(f.Path, "/")
		ok := len(parts) <= 4
		for _, part := range parts {
			ok = ok && partPattern.MatchString(part) && part != "__pycache__"
		}
		switch {
		case !ok:
			out = append(out, fmt.Sprintf("%q is not a file path a service can have: letters, digits, _ . and -, in at most three folders, none starting with a dot", f.Path))
		case f.Path == DefinitionFile:
			out = append(out, DefinitionFile+" is written by Studio; leave it out of the files")
		case seen[strings.ToLower(f.Path)]:
			out = append(out, f.Path+" is there twice")
		case len(f.Text) > MaxFileBytes:
			out = append(out, fmt.Sprintf("%s is larger than %d KB", f.Path, MaxFileBytes>>10))
		case !utf8.ValidString(f.Text) || strings.ContainsRune(f.Text, 0):
			out = append(out, f.Path+" is not text")
		}
		seen[strings.ToLower(f.Path)] = true
	}
	switch d.Language {
	case "go":
		if !seen["main.go"] {
			out = append(out, "a Go service needs main.go")
		}
		if !seen["go.mod"] {
			out = append(out, "a Go service needs go.mod (module and go lines; require lines only for what it imports beyond the standard library)")
		}
	case "python":
		if !seen["main.py"] {
			out = append(out, "a Python service needs main.py; libraries it needs go in requirements.txt")
		}
	}
	return out
}

// Invalid is why a service was not kept.
type Invalid struct{ Problems []string }

func (e *Invalid) Error() string {
	return "the service was not kept:\n- " + strings.Join(e.Problems, "\n- ")
}

// Sum is the digest of a service's code and what it is given: what a person approves.
func Sum(d Definition, files []File) (string, error) {
	texts := map[string]any{}
	for _, f := range files {
		texts[f.Path] = f.Text
	}
	env := append([]string{}, d.Env...)
	sort.Strings(env)
	list := make([]any, len(env))
	for i, name := range env {
		list[i] = name
	}
	return digest.Of(map[string]any{"name": d.Name, "language": d.Language, "env": list, "files": texts})
}

// Write keeps a service: its definition and its files, in place of the files it had. What Studio keeps
// about it (its approval, what was built) stays; an approval of other code no longer counts.
func Write(projectDir string, d Definition, files []File) (*Info, error) {
	if problems := Problems(d, files); len(problems) > 0 {
		return nil, &Invalid{Problems: problems}
	}
	dir, err := Dir(projectDir, d.Name)
	if err != nil {
		return nil, err
	}
	if _, err := os.Stat(dir); errors.Is(err, fs.ErrNotExist) {
		existing, _ := os.ReadDir(root(projectDir))
		if len(existing) >= MaxServices {
			return nil, fmt.Errorf("a project has %d services at most", MaxServices)
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	// The files it had go, except what Studio keeps.
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		if e.Name() != StateDir {
			if err := os.RemoveAll(filepath.Join(dir, e.Name())); err != nil {
				return nil, err
			}
		}
	}
	raw, err := json.MarshalIndent(d, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(dir, DefinitionFile), append(raw, '\n'), 0o644); err != nil {
		return nil, err
	}
	for _, f := range files {
		path := filepath.Join(dir, filepath.FromSlash(f.Path))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return nil, err
		}
		if err := os.WriteFile(path, []byte(f.Text), 0o644); err != nil {
			return nil, err
		}
	}
	return Read(projectDir, d.Name)
}

// Read returns a service as it stands on disk.
func Read(projectDir, name string) (*Info, error) {
	dir, err := Dir(projectDir, name)
	if err != nil {
		return nil, err
	}
	raw, err := os.ReadFile(filepath.Join(dir, DefinitionFile))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("this project has no service %q", name)
	}
	if err != nil {
		return nil, err
	}
	info := &Info{}
	if err := json.Unmarshal(raw, &info.Definition); err != nil {
		return nil, fmt.Errorf("%s of the service %s cannot be read: %w", DefinitionFile, name, err)
	}
	// The folder's name is the service's, whatever the file says.
	info.Name = name
	err = filepath.WalkDir(dir, func(path string, e fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if e.IsDir() {
			if path != dir && (strings.HasPrefix(e.Name(), ".") || e.Name() == "__pycache__") {
				return filepath.SkipDir
			}
			return nil
		}
		rel, _ := filepath.Rel(dir, path)
		rel = filepath.ToSlash(rel)
		if rel == DefinitionFile || !e.Type().IsRegular() || strings.HasPrefix(e.Name(), ".") {
			return nil
		}
		stat, err := e.Info()
		if err != nil {
			return err
		}
		if stat.Size() > MaxFileBytes {
			// Something the service left in its own folder; it is not code and is not shown, but it changes the digest.
			info.Files = append(info.Files, File{Path: rel, Text: fmt.Sprintf("(a file of %d bytes that is not part of the code as it was written)", stat.Size())})
			return nil
		}
		text, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		info.Files = append(info.Files, File{Path: rel, Text: string(text)})
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Slice(info.Files, func(i, j int) bool { return info.Files[i].Path < info.Files[j].Path })
	if info.Digest, err = Sum(info.Definition, info.Files); err != nil {
		return nil, err
	}
	if raw, err := os.ReadFile(filepath.Join(dir, StateDir, "approved.json")); err == nil {
		var a Approval
		if json.Unmarshal(raw, &a) == nil && a.Digest != "" {
			info.Approval = &a
			info.Approved = a.Digest == info.Digest
		}
	}
	return info, nil
}

// List returns a project's services, by name.
func List(projectDir string) ([]*Info, error) {
	entries, err := os.ReadDir(root(projectDir))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var out []*Info
	for _, e := range entries {
		if !e.IsDir() || !ValidName(e.Name()) {
			continue
		}
		if info, err := Read(projectDir, e.Name()); err == nil {
			out = append(out, info)
		}
	}
	return out, nil
}

// Approve records a person's yes to a service's code. given is the digest of what they read; when the code
// is no longer that, nothing is recorded.
func Approve(projectDir, name, given, by string, at time.Time) (*Info, error) {
	info, err := Read(projectDir, name)
	if err != nil {
		return nil, err
	}
	if given == "" || given != info.Digest {
		return nil, errors.New("the code has changed since it was shown. Read it again, then approve")
	}
	dir, _ := Dir(projectDir, name)
	if err := os.MkdirAll(filepath.Join(dir, StateDir), 0o755); err != nil {
		return nil, err
	}
	raw, err := json.MarshalIndent(Approval{Digest: given, By: by, At: at.UTC().Format(time.RFC3339)}, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(dir, StateDir, "approved.json"), append(raw, '\n'), 0o644); err != nil {
		return nil, err
	}
	return Read(projectDir, name)
}
