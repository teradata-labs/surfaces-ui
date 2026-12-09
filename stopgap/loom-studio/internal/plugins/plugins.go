// Package plugins is the know-how an engineer brings to a project: skills the agent reads when a job comes
// up, recipes, and MCP servers to connect. A plugin is copied into the project's folder from a folder on the
// machine or from GitHub, so the project carries it wherever it goes.
//
// A skill is guidance the agent follows, so only a person installs one. Nothing a plugin brings is run by
// Studio: scripts in it are files the agent can read, and an MCP server it describes is connected only when
// a person connects it.
package plugins

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"google.golang.org/protobuf/encoding/protojson"
	"gopkg.in/yaml.v3"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

const (
	// Dir is where a project keeps its plugins, one folder each.
	Dir = "plugins"
	// SkillsDir is where a project keeps skills that came by themselves, or that someone wrote there.
	SkillsDir = "skills"
	// sourceFile records where a copy came from. It is Studio's, not the plugin's.
	sourceFile = ".studio-source.json"
	skillFile  = "SKILL.md"

	// MaxFiles, MaxFile and MaxTotal bound what is copied.
	MaxFiles = 2000
	MaxFile  = 5 << 20
	MaxTotal = 50 << 20
	// MaxSkill is the most of a skill's file the agent is handed at once.
	MaxSkill = 60_000
)

var name = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,62}$`)

// Manager installs, lists and reads the plugins of projects.
type Manager struct {
	rt     *studio.Runtime
	getenv func(string) string
	client *http.Client
	// github is the address of GitHub's API.
	github string
	// local says whether a folder on the machine may be a source: not when Studio is served to people elsewhere.
	local func() bool
}

// New makes the plugin manager of a runtime.
func New(rt *studio.Runtime) *Manager {
	return &Manager{rt: rt, getenv: os.Getenv, client: &http.Client{Timeout: 2 * time.Minute}, github: "https://api.github.com", local: func() bool { return true }}
}

// SetGitHub points the manager at another address for GitHub's API, for a test or GitHub Enterprise.
func (m *Manager) SetGitHub(address string) { m.github = strings.TrimRight(address, "/") }

// SetLocal says when a folder on the machine may be a source.
func (m *Manager) SetLocal(allowed func() bool) { m.local = allowed }

// source is what Studio records beside a copy.
type source struct {
	Source string `json:"source"`
	Ref    string `json:"ref,omitempty"`
	Commit string `json:"commit,omitempty"`
	Digest string `json:"digest"`
	At     string `json:"at"`
	By     string `json:"by"`
}

type manifest struct {
	Name        string `json:"name"`
	DisplayName string `json:"displayName"`
	Version     string `json:"version"`
	Description string `json:"description"`
}

// clean makes a name of a title or a folder's name.
func clean(text string) string {
	text = strings.ToLower(strings.TrimSpace(text))
	var b strings.Builder
	for _, r := range text {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '_':
			b.WriteRune(r)
		case b.Len() > 0 && !strings.HasSuffix(b.String(), "-"):
			b.WriteByte('-')
		}
	}
	out := strings.Trim(b.String(), "-")
	if len(out) > 63 {
		out = strings.Trim(out[:63], "-")
	}
	return out
}

// front reads the name and description at the head of a SKILL.md, and returns the text after it.
func front(text string) (string, string, string) {
	text = strings.TrimPrefix(text, "\ufeff")
	rest, ok := strings.CutPrefix(strings.TrimLeft(text, "\r\n"), "---")
	if !ok {
		return "", "", text
	}
	head, body, ok := strings.Cut(rest, "\n---")
	if !ok {
		return "", "", text
	}
	if _, after, found := strings.Cut(body, "\n"); found {
		body = after
	} else {
		body = ""
	}
	var meta struct {
		Name        string `yaml:"name"`
		Description string `yaml:"description"`
	}
	if err := yaml.Unmarshal([]byte(head), &meta); err != nil {
		// Many skills write a description with a colon in it and no quotes, which is not YAML. Each field is
		// then taken as the rest of its line.
		meta.Name, meta.Description = "", ""
		for _, line := range strings.Split(head, "\n") {
			if value, ok := strings.CutPrefix(line, "name:"); ok && meta.Name == "" {
				meta.Name = strings.Trim(strings.TrimSpace(value), `"'`)
			}
			if value, ok := strings.CutPrefix(line, "description:"); ok && meta.Description == "" {
				meta.Description = strings.Trim(strings.TrimSpace(value), `"'`)
			}
		}
	}
	return strings.TrimSpace(meta.Name), strings.Join(strings.Fields(meta.Description), " "), body
}

// files lists the regular files under dir by slash path, sorted. Links and Studio's own record are left out.
func files(dir string) ([]string, error) {
	var out []string
	err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !d.Type().IsRegular() || d.Name() == sourceFile {
			return nil
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		out = append(out, filepath.ToSlash(rel))
		return nil
	})
	sort.Strings(out)
	return out, err
}

// digestOf is the digest of a folder's files: their paths and what is in them.
func digestOf(dir string) (string, error) {
	list, err := files(dir)
	if err != nil {
		return "", err
	}
	h := sha256.New()
	for _, rel := range list {
		raw, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(rel)))
		if err != nil {
			return "", err
		}
		fmt.Fprintf(h, "%s\x00%d\x00", rel, len(raw))
		h.Write(raw)
	}
	return "sha256:" + hex.EncodeToString(h.Sum(nil)), nil
}

// skill reads one skill's folder. It is nil when the folder is not a skill, and has a problem when it is one
// the agent could not use.
func skill(dir, plugin string) (*studiov1.Skill, string) {
	raw, err := os.ReadFile(filepath.Join(dir, skillFile))
	if err != nil {
		return nil, ""
	}
	folder := filepath.Base(dir)
	if len(raw) > MaxFile || !utf8.Valid(raw) {
		return nil, fmt.Sprintf("the skill %s is not text the agent can read", folder)
	}
	called, description, _ := front(string(raw))
	if called == "" {
		called = folder
	}
	if called = clean(called); called == "" {
		return nil, fmt.Sprintf("the skill in %s has no name", folder)
	}
	if description == "" {
		return nil, fmt.Sprintf("the skill %s does not say when to use it (its SKILL.md has no description), so the agent would never reach for it", called)
	}
	if len(description) > 1500 {
		description = description[:1500]
	}
	out := &studiov1.Skill{Name: called, Description: description, Plugin: plugin}
	if list, err := files(dir); err == nil {
		for _, f := range list {
			if f != skillFile && len(out.Files) < 200 {
				out.Files = append(out.Files, f)
			}
		}
	}
	return out, ""
}

// read describes a plugin's folder: what is in it that Studio uses, and what it does not.
func read(dir string) (*studiov1.Plugin, error) {
	out := &studiov1.Plugin{}
	var m manifest
	for _, at := range []string{filepath.Join(".claude-plugin", "plugin.json"), "plugin.json"} {
		raw, err := os.ReadFile(filepath.Join(dir, at))
		if err != nil {
			continue
		}
		if err := json.Unmarshal(raw, &m); err != nil {
			return nil, fmt.Errorf("its %s cannot be read", filepath.ToSlash(at))
		}
		break
	}
	_, skills := os.Stat(filepath.Join(dir, SkillsDir))
	_, recipes := os.Stat(filepath.Join(dir, "recipes"))
	_, servers := os.Stat(filepath.Join(dir, ".mcp.json"))
	if m.Name == "" && skills != nil && recipes != nil && servers != nil {
		// One skill by itself.
		s, problem := skill(dir, "")
		if s == nil {
			if problem != "" {
				return nil, errors.New(problem)
			}
			return nil, errors.New("this is neither a plugin nor a skill: it has no plugin.json, no skills or recipes folder and no SKILL.md")
		}
		out.Name, out.Title, out.Description, out.LoneSkill, out.Skills = s.Name, s.Name, s.Description, true, []*studiov1.Skill{s}
		return out, nil
	}
	out.Name, out.Title, out.Version, out.Description = clean(m.Name), m.DisplayName, m.Version, strings.Join(strings.Fields(m.Description), " ")
	if out.Title == "" {
		out.Title = m.Name
	}

	entries, _ := os.ReadDir(filepath.Join(dir, SkillsDir))
	seen := map[string]bool{}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		s, problem := skill(filepath.Join(dir, SkillsDir, e.Name()), out.Name)
		if problem != "" {
			out.Unused = append(out.Unused, "Left out: "+problem+".")
		}
		if s == nil {
			continue
		}
		if seen[s.Name] {
			out.Unused = append(out.Unused, fmt.Sprintf("Left out: a second skill named %s.", s.Name))
			continue
		}
		seen[s.Name] = true
		out.Skills = append(out.Skills, s)
	}

	entries, _ = os.ReadDir(filepath.Join(dir, "recipes"))
	for _, e := range entries {
		id, ok := strings.CutSuffix(e.Name(), ".json")
		if e.IsDir() || !ok {
			continue
		}
		if _, err := recipe(dir, id); err != nil {
			out.Unused = append(out.Unused, fmt.Sprintf("Left out: the recipe %s cannot be read.", id))
			continue
		}
		out.Recipes = append(out.Recipes, id)
	}

	list, err := mcpServers(dir)
	if err != nil {
		out.Unused = append(out.Unused, "Left out: its .mcp.json cannot be read.")
	}
	out.Servers = list

	for _, part := range []struct{ at, what string }{
		{"hooks", "Its hooks are not used: Studio runs no code a plugin brings."},
		{"commands", "Its commands are not used: Studio has no slash commands."},
		{"agents", "Its agents are not used: the project has one agent, Loom's."},
		{"bin", "Its programs are not run."},
		{"output-styles", "Its output styles are not used."},
		{".lsp.json", "Its language servers are not used."},
	} {
		if _, err := os.Stat(filepath.Join(dir, part.at)); err == nil {
			out.Unused = append(out.Unused, part.what)
		}
	}
	for _, s := range out.Skills {
		for _, f := range s.Files {
			if strings.HasPrefix(f, "scripts/") {
				out.Unused = append(out.Unused, "Scripts in its skills are not run. The agent can read them.")
				return out, nil
			}
		}
	}
	return out, nil
}

// recipe reads one recipe of a plugin's folder.
func recipe(dir, id string) (*studiov1.Recipe, error) {
	if !name.MatchString(id) {
		return nil, fmt.Errorf("%q is not a recipe's name", id)
	}
	raw, err := os.ReadFile(filepath.Join(dir, "recipes", id+".json"))
	if err != nil {
		return nil, err
	}
	r := &studiov1.Recipe{}
	if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(raw, r); err != nil {
		return nil, err
	}
	if r.GetWorkflow() == nil || strings.TrimSpace(r.GetTitle()) == "" {
		return nil, errors.New("it has no title or no workflow")
	}
	return r, nil
}

var variable = regexp.MustCompile(`^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$`)

// rootVariable is what a plugin writes for its own folder.
const rootVariable = "${CLAUDE_PLUGIN_ROOT}"

// mcpServers reads the MCP servers a plugin describes, as Studio would connect each. Studio keeps the name of
// an environment variable and never a value, so a server written with a value in it cannot be connected as
// written, and says so.
func mcpServers(dir string) ([]*studiov1.PluginServer, error) {
	raw, err := os.ReadFile(filepath.Join(dir, ".mcp.json"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	type entry struct {
		Type    string            `json:"type"`
		URL     string            `json:"url"`
		Headers map[string]string `json:"headers"`
		Command string            `json:"command"`
		Args    []string          `json:"args"`
		Env     map[string]string `json:"env"`
	}
	var doc struct {
		Servers map[string]entry `json:"mcpServers"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, err
	}
	if doc.Servers == nil {
		if err := json.Unmarshal(raw, &doc.Servers); err != nil {
			return nil, err
		}
	}
	plugin := filepath.ToSlash(filepath.Join(Dir, filepath.Base(dir)))
	var out []*studiov1.PluginServer
	for called, e := range doc.Servers {
		s := &studiov1.PluginServer{Name: strings.ReplaceAll(clean(called), "-", "_"), Url: e.URL, Command: e.Command}
		problem := func(text string) {
			if s.Problem == "" {
				s.Problem = text
			}
		}
		if s.Name == "" {
			continue
		}
		if e.Type == "sse" {
			problem("It is reached the older way (SSE), which Studio does not speak.")
		}
		if strings.Contains(e.URL, "${") {
			problem("Its address is written with a variable in it. Add it by hand under Data, Connections.")
		}
		for header, value := range e.Headers {
			key, bearer := strings.CutPrefix(value, "Bearer ")
			ref := variable.FindStringSubmatch(strings.TrimSpace(key))
			switch {
			case ref == nil:
				problem("The header " + header + " is written with a value, not a variable. Studio keeps only the name of a variable; add the server by hand under Data, Connections.")
			case s.Secret != "":
				problem("It sends more than one key. Studio sends one.")
			case bearer && strings.EqualFold(header, "Authorization"):
				s.Secret = ref[1]
			case bearer:
				problem("The header " + header + " is sent with Bearer before the key, which Studio does only for Authorization.")
			default:
				s.Header, s.Secret = header, ref[1]
			}
		}
		if strings.Contains(e.Command, rootVariable) {
			problem("Its program is inside the plugin. Studio does not start a program a plugin brings.")
		}
		for _, arg := range e.Args {
			// The server is started in the project's folder, so the plugin's own folder is this path from there.
			s.Args = append(s.Args, strings.ReplaceAll(arg, rootVariable, plugin))
		}
		for key, value := range e.Env {
			if ref := variable.FindStringSubmatch(strings.TrimSpace(value)); ref != nil && ref[1] == key {
				s.Env = append(s.Env, key)
				continue
			}
			problem("The variable " + key + " is written with a value. Studio gives a program variables by name only: set " + key + " where Studio runs and add the server by hand under Data, Connections.")
		}
		sort.Strings(s.Env)
		if (e.URL == "") == (e.Command == "") {
			problem("It gives neither an address nor a program, or both.")
		}
		out = append(out, s)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

// described reads a copy in a project: what is in it and where it came from.
func (m *Manager) described(id, dir string, lone bool) (*studiov1.Plugin, error) {
	p, err := read(dir)
	if err != nil {
		return nil, err
	}
	if lone != p.LoneSkill {
		return nil, errors.New("it is not what its folder says it is")
	}
	// The folder is the name: it is what remove and the agent's tools go by.
	p.Name = filepath.Base(dir)
	for _, s := range p.Skills {
		if !lone {
			s.Plugin = p.Name
		}
	}
	p.Source = "written in the project's folder"
	if raw, err := os.ReadFile(filepath.Join(dir, sourceFile)); err == nil {
		var src source
		if json.Unmarshal(raw, &src) == nil {
			p.Source, p.Ref, p.Commit, p.Digest, p.InstalledAt, p.InstalledBy = src.Source, src.Ref, src.Commit, src.Digest, src.At, src.By
			if now, err := digestOf(dir); err == nil {
				p.Changed = now != src.Digest
			}
		}
	}
	connected := map[string]bool{}
	if list, err := m.rt.Connections(id); err == nil {
		for _, c := range list {
			connected[c.Name] = true
		}
	}
	for _, s := range p.Servers {
		s.Connected = connected[s.Name]
	}
	return p, nil
}

// List is the plugins and the lone skills of a project, by name. One that cannot be read is listed with why.
func (m *Manager) List(id string) ([]*studiov1.Plugin, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	var out []*studiov1.Plugin
	for _, kind := range []struct {
		dir  string
		lone bool
	}{{Dir, false}, {SkillsDir, true}} {
		entries, _ := os.ReadDir(filepath.Join(dir, kind.dir))
		for _, e := range entries {
			if !e.IsDir() || !name.MatchString(e.Name()) {
				continue
			}
			p, err := m.described(id, filepath.Join(dir, kind.dir, e.Name()), kind.lone)
			if err != nil {
				p = &studiov1.Plugin{Name: e.Name(), Title: e.Name(), LoneSkill: kind.lone, Unused: []string{"It cannot be used: " + err.Error() + "."}}
			}
			out = append(out, p)
		}
	}
	return out, nil
}

// Skills is every skill the project's agent can read. A name two plugins both use is written plugin/name.
func (m *Manager) Skills(id string) ([]*studiov1.Skill, error) {
	list, err := m.List(id)
	if err != nil {
		return nil, err
	}
	count := map[string]int{}
	for _, p := range list {
		for _, s := range p.Skills {
			count[s.Name]++
		}
	}
	out := []*studiov1.Skill{}
	for _, p := range list {
		for _, s := range p.Skills {
			if count[s.Name] > 1 && s.Plugin != "" {
				s.Name = s.Plugin + "/" + s.Name
			}
			out = append(out, s)
		}
	}
	return out, nil
}

// skillDir finds a skill's folder by the name Skills gives it.
func (m *Manager) skillDir(id, called string) (string, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return "", err
	}
	list, err := m.List(id)
	if err != nil {
		return "", err
	}
	plugin, short, qualified := strings.Cut(called, "/")
	if !qualified {
		plugin, short = "", called
	}
	var found []string
	for _, p := range list {
		if p.LoneSkill {
			if !qualified && p.Name == short {
				found = append(found, filepath.Join(dir, SkillsDir, p.Name))
			}
			continue
		}
		if qualified && p.Name != plugin {
			continue
		}
		entries, _ := os.ReadDir(filepath.Join(dir, Dir, p.Name, SkillsDir))
		for _, e := range entries {
			at := filepath.Join(dir, Dir, p.Name, SkillsDir, e.Name())
			if s, _ := skill(at, p.Name); s != nil && s.Name == short {
				found = append(found, at)
				break
			}
		}
	}
	switch len(found) {
	case 0:
		return "", fmt.Errorf("the project has no skill named %q", called)
	case 1:
		return found[0], nil
	}
	return "", fmt.Errorf("more than one plugin has a skill named %q: name it plugin/skill", called)
}

// ReadSkill returns a skill's guidance, or with file another text file of its folder, and whether there was
// more than can be handed over at once.
func (m *Manager) ReadSkill(id, called, file string) (string, bool, error) {
	dir, err := m.skillDir(id, called)
	if err != nil {
		return "", false, err
	}
	rel := skillFile
	if file != "" {
		rel = filepath.FromSlash(file)
		if !filepath.IsLocal(rel) {
			return "", false, fmt.Errorf("%q is not a file of the skill", file)
		}
	}
	path := filepath.Join(dir, rel)
	// A link out of the skill's folder is not followed.
	real, err := filepath.EvalSymlinks(path)
	root, rootErr := filepath.EvalSymlinks(dir)
	if err != nil || rootErr != nil {
		return "", false, fmt.Errorf("the skill %s has no file %s", called, file)
	}
	if inside, err := filepath.Rel(root, real); err != nil || !filepath.IsLocal(inside) {
		return "", false, fmt.Errorf("%q is not a file of the skill", file)
	}
	info, err := os.Stat(real)
	if err != nil || !info.Mode().IsRegular() {
		return "", false, fmt.Errorf("the skill %s has no file %s", called, file)
	}
	if info.Size() > MaxFile {
		return "", false, fmt.Errorf("%s is too large to read", file)
	}
	raw, err := os.ReadFile(real)
	if err != nil {
		return "", false, err
	}
	if !utf8.Valid(raw) {
		return "", false, fmt.Errorf("%s is not text", file)
	}
	text := string(raw)
	if file == "" {
		_, _, text = front(text)
	}
	if len(text) > MaxSkill {
		return strings.ToValidUTF8(text[:MaxSkill], ""), true, nil
	}
	return text, false, nil
}

// Recipes is the recipes the project's plugins bring, whole. A recipe's id is plugin/recipe.
func (m *Manager) Recipes(id string) ([]*studiov1.Recipe, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	list, err := m.List(id)
	if err != nil {
		return nil, err
	}
	var out []*studiov1.Recipe
	for _, p := range list {
		for _, rid := range p.Recipes {
			r, err := recipe(filepath.Join(dir, Dir, p.Name), rid)
			if err != nil {
				continue
			}
			r.Id, r.Plugin, r.SavedHere = p.Name+"/"+rid, p.Name, false
			out = append(out, r)
		}
	}
	return out, nil
}

// person says who is asking, and refuses the agent and Studio itself.
func person(ctx context.Context, what string) (string, error) {
	who := studio.Actor(ctx)
	if who == "" || who == "agent" || who == "Studio" {
		return "", fmt.Errorf("%s is for a person to do, in the window under Skills: it changes what the agent is told", what)
	}
	return who, nil
}

func counted(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %s", n, many)
}

// Install copies a plugin, or one skill, into the project. One already there under the same name is replaced.
func (m *Manager) Install(ctx context.Context, id, from, secret string) (*studiov1.Plugin, string, error) {
	who, err := person(ctx, "Installing a plugin")
	if err != nil {
		return nil, "", err
	}
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return nil, "", err
	}
	from = strings.TrimSpace(from)
	if from == "" {
		return nil, "", errors.New("say where it is: a folder on this machine, or owner/repo on GitHub")
	}
	// It is fetched beside where it will be kept, so that putting it in place is one rename.
	temp, err := os.MkdirTemp(dir, ".installing-")
	if err != nil {
		return nil, "", err
	}
	defer os.RemoveAll(temp)
	fetched := filepath.Join(temp, "it")
	src := source{At: time.Now().UTC().Format(time.RFC3339), By: who}
	if filepath.IsAbs(from) || strings.HasPrefix(from, "~") || strings.HasPrefix(from, ".") {
		if secret != "" {
			return nil, "", errors.New("a folder on this machine needs no token")
		}
		if !m.local() {
			return nil, "", errors.New("a folder can be a source only in the Studio on the machine it is on. From here, give owner/repo on GitHub")
		}
		if home, err := os.UserHomeDir(); err == nil && (from == "~" || strings.HasPrefix(from, "~/")) {
			from = filepath.Join(home, strings.TrimPrefix(from, "~"))
		}
		if !filepath.IsAbs(from) {
			return nil, "", errors.New("give the folder's whole path")
		}
		if err := copyFolder(from, fetched); err != nil {
			return nil, "", err
		}
		src.Source = filepath.Clean(from)
	} else {
		repo, err := parseGitHub(from)
		if err != nil {
			return nil, "", err
		}
		commit, err := m.fetchGitHub(ctx, repo, secret, fetched)
		if err != nil {
			return nil, "", err
		}
		src.Source, src.Ref, src.Commit = repo.String(), repo.ref, commit
	}

	p, err := read(fetched)
	if err != nil {
		return nil, "", err
	}
	if p.Name == "" {
		p.Name = clean(filepath.Base(strings.TrimRight(src.Source, "/")))
	}
	if !name.MatchString(p.Name) {
		return nil, "", errors.New("it has no usable name: give it one in its plugin.json, or in the skill's SKILL.md")
	}
	if len(p.Skills) == 0 && len(p.Recipes) == 0 && len(p.Servers) == 0 {
		why := "it has no skills, recipes or MCP servers"
		if len(p.Unused) > 0 {
			why += ". " + strings.Join(p.Unused, " ")
		}
		return nil, "", errors.New("there is nothing in it Studio can use: " + why)
	}
	if src.Digest, err = digestOf(fetched); err != nil {
		return nil, "", err
	}
	record, _ := json.MarshalIndent(src, "", "  ")
	if err := os.WriteFile(filepath.Join(fetched, sourceFile), append(record, '\n'), 0o644); err != nil {
		return nil, "", err
	}
	kind := Dir
	if p.LoneSkill {
		kind = SkillsDir
	}
	target := filepath.Join(dir, kind, p.Name)
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return nil, "", err
	}
	_, replaced := os.Stat(target)
	if err := os.RemoveAll(target); err != nil {
		return nil, "", err
	}
	if err := os.Rename(fetched, target); err != nil {
		return nil, "", err
	}
	out, err := m.described(id, target, p.LoneSkill)
	if err != nil {
		return nil, "", err
	}

	what := "the plugin " + out.Name
	if out.LoneSkill {
		what = "the skill " + out.Name
	}
	if out.Version != "" {
		what += " " + out.Version
	}
	verb := "Installed"
	if replaced == nil {
		verb = "Replaced"
	}
	summary := fmt.Sprintf("%s %s from %s", verb, what, src.Source)
	if src.Commit != "" {
		summary += " at " + short(src.Commit)
	}
	if !out.LoneSkill {
		var parts []string
		if n := len(out.Skills); n > 0 {
			parts = append(parts, counted(n, "skill", "skills"))
		}
		if n := len(out.Recipes); n > 0 {
			parts = append(parts, counted(n, "recipe", "recipes"))
		}
		if n := len(out.Servers); n > 0 {
			parts = append(parts, counted(n, "MCP server to connect", "MCP servers to connect"))
		}
		summary += ": " + strings.Join(parts, ", ")
	}
	m.rt.Audit(ctx, id, "plugin.installed", out.Name, summary, src.Digest)
	return out, summary, nil
}

func short(commit string) string {
	if len(commit) > 10 {
		return commit[:10]
	}
	return commit
}

// Remove takes a plugin or a lone skill out of the project. Connections made from it stay until removed.
func (m *Manager) Remove(ctx context.Context, id, called string) (string, error) {
	if _, err := person(ctx, "Removing a plugin"); err != nil {
		return "", err
	}
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return "", err
	}
	if !name.MatchString(called) {
		return "", fmt.Errorf("the project has no plugin or skill named %q", called)
	}
	for _, kind := range []string{Dir, SkillsDir} {
		target := filepath.Join(dir, kind, called)
		if info, err := os.Stat(target); err != nil || !info.IsDir() {
			continue
		}
		if err := os.RemoveAll(target); err != nil {
			return "", err
		}
		what := "plugin"
		if kind == SkillsDir {
			what = "skill"
		}
		summary := fmt.Sprintf("Removed the %s %s", what, called)
		m.rt.Audit(ctx, id, "plugin.removed", called, summary, "")
		return summary, nil
	}
	return "", fmt.Errorf("the project has no plugin or skill named %q", called)
}

// Connect adds an MCP server a plugin describes to the project's connections, as the person asking.
func (m *Manager) Connect(ctx context.Context, id, plugin, server string) (string, error) {
	if _, err := person(ctx, "Connecting a plugin's MCP server"); err != nil {
		return "", err
	}
	list, err := m.List(id)
	if err != nil {
		return "", err
	}
	for _, p := range list {
		if p.Name != plugin || p.LoneSkill {
			continue
		}
		for _, s := range p.Servers {
			if s.Name != server {
				continue
			}
			if s.Problem != "" {
				return "", errors.New(s.Problem)
			}
			return m.rt.Connect(ctx, id, studio.Connection{Name: s.Name, Kind: "mcp", URL: s.Url, Header: s.Header, Secret: s.Secret, Command: s.Command, Args: s.Args, Env: s.Env})
		}
	}
	return "", fmt.Errorf("the plugin %s describes no MCP server named %q", plugin, server)
}
