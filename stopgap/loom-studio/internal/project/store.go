// Package project keeps Studio's projects on disk. A project is one folder
// that holds everything an app needs: its document, its database, the
// statements that built the database, the operations that may change it,
// its services and the notes agents read. Copy the folder and the app goes with it.
package project

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// Files and folders inside a project folder.
const (
	ManifestFile   = "studio.json"
	AppFile        = "app.json"
	ContextFile    = "context.md"
	OperationsFile = "operations.json"
	DatabaseFile   = "data/app.duckdb"
	VersionsDir    = "versions"
	ChangesDir     = "changes"
	ServicesDir    = "services"
)

// ErrNotFound is returned for a project, version or file that is not there.
var ErrNotFound = errors.New("not found")

// Manifest is studio.json: what a project is called and when it changed.
type Manifest struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
	CreatedAt   string `json:"createdAt"`
	UpdatedAt   string `json:"updatedAt"`
	AppVersion  uint32 `json:"appVersion"`
}

// Version is one kept version of the app document.
type Version struct {
	Version uint32 `json:"version"`
	SavedAt string `json:"savedAt"`
	Note    string `json:"note,omitempty"`
	Author  string `json:"author"`
}

// Change is one statement that changed the database.
type Change struct {
	Number    uint32
	AppliedAt string
	Summary   string
	SQL       string
}

// Store is the workspace folder: one sub-folder per project.
type Store struct {
	root string
	only string
	mu   sync.Mutex
	now  func() time.Time
}

// Only makes the store hold one project: every other id reads as not there,
// and projects can be neither made nor deleted. It is how a project that was
// handed over is served. It is called once, before the store is used.
func (s *Store) Only(id string) error {
	if _, err := s.Dir(id); err != nil {
		return err
	}
	s.only = id
	return nil
}

// Single is the one project the store holds, or empty when it holds a workspace of them.
func (s *Store) Single() string { return s.only }

// ErrSingle is why a project cannot be made or deleted in a store that holds one project.
var ErrSingle = errors.New("this Studio serves one project; projects are made and deleted in the Studio it was built in")

// NewStore opens the workspace at root, making the folder when it is missing.
func NewStore(root string) (*Store, error) {
	if err := os.MkdirAll(root, 0o755); err != nil {
		return nil, fmt.Errorf("the workspace folder %s could not be made: %w", root, err)
	}
	return &Store{root: root, now: time.Now}, nil
}

// Root is the workspace folder.
func (s *Store) Root() string { return s.root }

var idPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,62}$`)

// ValidID reports whether id can name a project folder. It is what keeps a
// project id from reaching outside the workspace.
func ValidID(id string) bool { return idPattern.MatchString(id) }

// Dir is a project's folder. The id is checked, so the path stays inside the workspace.
func (s *Store) Dir(id string) (string, error) {
	if !ValidID(id) {
		return "", fmt.Errorf("%q is not a project id: %w", id, ErrNotFound)
	}
	if s.only != "" && id != s.only {
		return "", fmt.Errorf("no project %q: %w", id, ErrNotFound)
	}
	dir := filepath.Join(s.root, id)
	if _, err := os.Stat(filepath.Join(dir, ManifestFile)); err != nil {
		return "", fmt.Errorf("no project %q: %w", id, ErrNotFound)
	}
	return dir, nil
}

func (s *Store) stamp() string { return s.now().UTC().Format(time.RFC3339) }

var slugDrop = regexp.MustCompile(`[^a-z0-9]+`)

// Slug turns a title into a folder name.
func Slug(title string) string {
	slug := strings.Trim(slugDrop.ReplaceAllString(strings.ToLower(title), "-"), "-")
	if len(slug) > 40 {
		slug = strings.Trim(slug[:40], "-")
	}
	if slug == "" {
		slug = "app"
	}
	return slug
}

// Create makes a project with an empty database folder and a one-page app.
func (s *Store) Create(title, description string) (*Manifest, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return nil, errors.New("a project needs a title")
	}
	if s.only != "" {
		return nil, ErrSingle
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	base := Slug(title)
	id := base
	for n := 2; ; n++ {
		if _, err := os.Stat(filepath.Join(s.root, id)); errors.Is(err, os.ErrNotExist) {
			break
		}
		id = fmt.Sprintf("%s-%d", base, n)
	}
	dir := filepath.Join(s.root, id)
	for _, sub := range []string{"data", VersionsDir, ChangesDir, ServicesDir} {
		if err := os.MkdirAll(filepath.Join(dir, sub), 0o755); err != nil {
			return nil, err
		}
	}
	now := s.stamp()
	m := &Manifest{ID: id, Title: title, Description: strings.TrimSpace(description), CreatedAt: now, UpdatedAt: now}
	if err := writeJSON(filepath.Join(dir, ManifestFile), m); err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(dir, AppFile), StarterApp(id, title), 0o644); err != nil {
		return nil, err
	}
	notes := fmt.Sprintf("# %s\n\n%s\n\n## Words and what they mean\n\n## Rules to keep\n", title, m.Description)
	if err := os.WriteFile(filepath.Join(dir, ContextFile), []byte(notes), 0o644); err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(dir, OperationsFile), []byte("{\n  \"operations\": []\n}\n"), 0o644); err != nil {
		return nil, err
	}
	return m, nil
}

// StarterApp is the document a new project begins with: one page that says what to do next.
func StarterApp(id, title string) []byte {
	const catalog = "urn:surfaces:catalog:analytics:v1"
	app := map[string]any{
		"id": id, "title": title, "catalogId": catalog, "a2ui": "1.0",
		"nav": []any{map[string]any{"label": "Home", "to": "/"}},
		"pages": []any{map[string]any{
			"route": "/",
			"page": map[string]any{
				"id": "home", "title": title, "catalogId": catalog, "a2ui": "1.0",
				"components": []any{
					map[string]any{"id": "root", "component": "Column", "children": []any{"heading", "hint"}},
					map[string]any{"id": "heading", "component": "Text", "text": title, "variant": "h1"},
					map[string]any{"id": "hint", "component": "Text", "text": "This app is empty. Say what it should do in the chat, and it is built here."},
				},
			},
		}},
	}
	out, _ := json.MarshalIndent(app, "", "  ")
	return append(out, '\n')
}

// Get reads a project's manifest.
func (s *Store) Get(id string) (*Manifest, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return nil, err
	}
	var m Manifest
	if err := readJSON(filepath.Join(dir, ManifestFile), &m); err != nil {
		return nil, err
	}
	m.ID = id
	return &m, nil
}

// List returns every project, the most recently changed first.
func (s *Store) List() ([]*Manifest, error) {
	entries, err := os.ReadDir(s.root)
	if err != nil {
		return nil, err
	}
	var out []*Manifest
	for _, e := range entries {
		if !e.IsDir() || !ValidID(e.Name()) || (s.only != "" && e.Name() != s.only) {
			continue
		}
		if m, err := s.Get(e.Name()); err == nil {
			out = append(out, m)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt > out[j].UpdatedAt })
	return out, nil
}

// Delete removes a project's folder.
func (s *Store) Delete(id string) error {
	if s.only != "" {
		return ErrSingle
	}
	dir, err := s.Dir(id)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return os.RemoveAll(dir)
}

// App reads the app document in use.
func (s *Store) App(id string) ([]byte, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return nil, err
	}
	return os.ReadFile(filepath.Join(dir, AppFile))
}

// SaveApp keeps doc as a new version and puts it in use. The caller has
// checked the document; this only requires it to be a JSON object.
func (s *Store) SaveApp(id string, doc []byte, note, author string) (*Version, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return nil, err
	}
	var object map[string]any
	if err := json.Unmarshal(doc, &object); err != nil {
		return nil, fmt.Errorf("the app document is not a JSON object: %w", err)
	}
	pretty, err := json.MarshalIndent(object, "", "  ")
	if err != nil {
		return nil, err
	}
	pretty = append(pretty, '\n')
	s.mu.Lock()
	defer s.mu.Unlock()
	var m Manifest
	if err := readJSON(filepath.Join(dir, ManifestFile), &m); err != nil {
		return nil, err
	}
	versions, err := readVersions(dir)
	if err != nil {
		return nil, err
	}
	// The document a project began with is kept as version 1 the first time it is replaced, so it can be restored.
	if len(versions) == 0 {
		if first, err := os.ReadFile(filepath.Join(dir, AppFile)); err == nil {
			versions = append(versions, Version{Version: 1, SavedAt: m.CreatedAt, Note: "The empty app", Author: "studio"})
			if err := os.WriteFile(versionPath(dir, 1), first, 0o644); err != nil {
				return nil, err
			}
		}
	}
	v := Version{Version: uint32(len(versions) + 1), SavedAt: s.stamp(), Note: strings.TrimSpace(note), Author: author}
	if err := os.WriteFile(versionPath(dir, v.Version), pretty, 0o644); err != nil {
		return nil, err
	}
	versions = append(versions, v)
	if err := writeJSON(filepath.Join(dir, VersionsDir, "index.json"), versions); err != nil {
		return nil, err
	}
	if err := writeFileAtomic(filepath.Join(dir, AppFile), pretty); err != nil {
		return nil, err
	}
	m.AppVersion, m.UpdatedAt = v.Version, v.SavedAt
	if title, ok := object["title"].(string); ok && strings.TrimSpace(title) != "" {
		m.Title = title
	}
	if err := writeJSON(filepath.Join(dir, ManifestFile), &m); err != nil {
		return nil, err
	}
	return &v, nil
}

// Versions returns the kept versions, newest first.
func (s *Store) Versions(id string) ([]Version, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return nil, err
	}
	versions, err := readVersions(dir)
	if err != nil {
		return nil, err
	}
	sort.Slice(versions, func(i, j int) bool { return versions[i].Version > versions[j].Version })
	return versions, nil
}

// Version returns one kept version and its document.
func (s *Store) Version(id string, number uint32) (*Version, []byte, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return nil, nil, err
	}
	versions, err := readVersions(dir)
	if err != nil {
		return nil, nil, err
	}
	for _, v := range versions {
		if v.Version == number {
			doc, err := os.ReadFile(versionPath(dir, number))
			if err != nil {
				return nil, nil, err
			}
			return &v, doc, nil
		}
	}
	return nil, nil, fmt.Errorf("project %q has no version %d: %w", id, number, ErrNotFound)
}

// Context reads the project's notes for agents.
func (s *Store) Context(id string) (string, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return "", err
	}
	notes, err := os.ReadFile(filepath.Join(dir, ContextFile))
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	return string(notes), err
}

// SaveContext replaces the project's notes for agents.
func (s *Store) SaveContext(id, notes string) error {
	dir, err := s.Dir(id)
	if err != nil {
		return err
	}
	if !strings.HasSuffix(notes, "\n") {
		notes += "\n"
	}
	return writeFileAtomic(filepath.Join(dir, ContextFile), []byte(notes))
}

// ConversationFile is what the person and the agent have said, as the window
// keeps it. It can hold values from the data, so it stays in the project.
const ConversationFile = "conversation.json"

// MaxConversationBytes bounds the kept conversation.
const MaxConversationBytes = 8 << 20

// Conversation reads the kept conversation; empty when there is none.
func (s *Store) Conversation(id string) (string, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return "", err
	}
	doc, err := os.ReadFile(filepath.Join(dir, ConversationFile))
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	return string(doc), err
}

// SaveConversation replaces the kept conversation. It must be JSON.
func (s *Store) SaveConversation(id, doc string) error {
	dir, err := s.Dir(id)
	if err != nil {
		return err
	}
	if len(doc) > MaxConversationBytes {
		return fmt.Errorf("the conversation is too long to keep (%d MB at most)", MaxConversationBytes>>20)
	}
	if !json.Valid([]byte(doc)) {
		return errors.New("the conversation is not JSON")
	}
	return writeFileAtomic(filepath.Join(dir, ConversationFile), []byte(doc))
}

// AppendChange records statements that changed the database, as the next
// numbered .sql file, so the database can be built again from nothing.
func (s *Store) AppendChange(id, summary, sql string) (*Change, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	existing, err := readChanges(dir)
	if err != nil {
		return nil, err
	}
	c := &Change{Number: uint32(len(existing) + 1), AppliedAt: s.stamp(), Summary: oneLine(summary), SQL: strings.TrimSpace(sql)}
	body := fmt.Sprintf("-- %s\n-- %s\n%s\n", c.AppliedAt, c.Summary, c.SQL)
	if err := os.MkdirAll(filepath.Join(dir, ChangesDir), 0o755); err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(dir, ChangesDir, fmt.Sprintf("%04d.sql", c.Number)), []byte(body), 0o644); err != nil {
		return nil, err
	}
	return c, nil
}

// Changes returns the recorded statements in the order they ran.
func (s *Store) Changes(id string) ([]Change, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return nil, err
	}
	return readChanges(dir)
}

func readChanges(dir string) ([]Change, error) {
	files, err := filepath.Glob(filepath.Join(dir, ChangesDir, "[0-9][0-9][0-9][0-9].sql"))
	if err != nil {
		return nil, err
	}
	sort.Strings(files)
	out := make([]Change, 0, len(files))
	for i, file := range files {
		raw, err := os.ReadFile(file)
		if err != nil {
			return nil, err
		}
		c := Change{Number: uint32(i + 1)}
		lines := strings.SplitN(string(raw), "\n", 3)
		if len(lines) == 3 && strings.HasPrefix(lines[0], "-- ") && strings.HasPrefix(lines[1], "-- ") {
			c.AppliedAt, c.Summary, c.SQL = strings.TrimPrefix(lines[0], "-- "), strings.TrimPrefix(lines[1], "-- "), strings.TrimSpace(lines[2])
		} else {
			c.SQL = strings.TrimSpace(string(raw))
		}
		out = append(out, c)
	}
	return out, nil
}

func oneLine(text string) string { return strings.Join(strings.Fields(text), " ") }

func versionPath(dir string, n uint32) string {
	return filepath.Join(dir, VersionsDir, fmt.Sprintf("%04d.json", n))
}

func readVersions(dir string) ([]Version, error) {
	var versions []Version
	err := readJSON(filepath.Join(dir, VersionsDir, "index.json"), &versions)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	return versions, err
}

func readJSON(path string, into any) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, into); err != nil {
		return fmt.Errorf("%s is not valid JSON: %w", filepath.Base(path), err)
	}
	return nil
}

func writeJSON(path string, value any) error {
	raw, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(path, append(raw, '\n'))
}

// writeFileAtomic writes beside the file and renames, so a reader never sees half a document.
func writeFileAtomic(path string, data []byte) error {
	// Each writer has its own temporary file: two writing the same path at once must not take each other's.
	tmp, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".*.tmp")
	if err != nil {
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	if err := os.Chmod(tmp.Name(), 0o644); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	if err := os.Rename(tmp.Name(), path); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	return nil
}
