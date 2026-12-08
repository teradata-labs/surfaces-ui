package project

import (
	"bufio"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
)

// AuditFile is the project's audit trail: one JSON object a line, oldest first, only ever added to.
const AuditFile = "audit.jsonl"

// AuditEntry is one thing that was done in a project. It never holds row values or secrets.
type AuditEntry struct {
	At      string `json:"at"`
	Actor   string `json:"actor"`
	Action  string `json:"action"`
	Subject string `json:"subject,omitempty"`
	Summary string `json:"summary,omitempty"`
	Digest  string `json:"digest,omitempty"`
}

// AppendAudit adds a line to a project's audit trail, stamped now.
func (s *Store) AppendAudit(id string, e AuditEntry) error {
	dir, err := s.Dir(id)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	e.At = s.stamp()
	e.Summary = oneLine(e.Summary)
	line, err := json.Marshal(e)
	if err != nil {
		return err
	}
	f, err := os.OpenFile(filepath.Join(dir, AuditFile), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	if _, err := f.Write(append(line, '\n')); err != nil {
		return err
	}
	return f.Sync()
}

// Audit returns the newest entries first, at most limit of them (200 when limit is 0).
func (s *Store) Audit(id string, limit int) ([]AuditEntry, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return nil, err
	}
	if limit <= 0 {
		limit = 200
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	f, err := os.Open(filepath.Join(dir, AuditFile))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var all []AuditEntry
	scan := bufio.NewScanner(f)
	scan.Buffer(make([]byte, 0, 64*1024), 1<<20)
	for scan.Scan() {
		var e AuditEntry
		if json.Unmarshal(scan.Bytes(), &e) == nil && e.At != "" {
			all = append(all, e)
		}
	}
	if err := scan.Err(); err != nil {
		return nil, err
	}
	out := make([]AuditEntry, 0, min(limit, len(all)))
	for i := len(all) - 1; i >= 0 && len(out) < limit; i-- {
		out = append(out, all[i])
	}
	return out, nil
}

// ImportsDir is where a person puts files for a project to load.
const ImportsDir = "imports"

// ImportPath resolves a file name inside a project's imports folder, and refuses anything that would leave it.
func (s *Store) ImportPath(id, file string) (string, error) {
	dir, err := s.Dir(id)
	if err != nil {
		return "", err
	}
	if file == "" || file != filepath.Base(file) || file[0] == '.' {
		return "", errors.New("\"" + file + "\" is not a file name in the project's " + ImportsDir + " folder")
	}
	path := filepath.Join(dir, ImportsDir, file)
	if info, err := os.Stat(path); err != nil || info.IsDir() {
		return "", errors.New("there is no " + file + " in the project's " + ImportsDir + " folder")
	}
	return path, nil
}
