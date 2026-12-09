// Package workflow is a project's repeatable work: steps that bring data
// in, change it, hand part of it to an agent and stop for a person. A run
// is kept as a file in the project's folder as it goes, and everything done
// is added to the project's audit trail, so both outlast this process and
// the agent's server.
package workflow

import (
	"encoding/json"
	"errors"
	"fmt"
	"github.com/teradata-labs/loom-studio/internal/documents"
	"github.com/teradata-labs/loom-studio/internal/teradata"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/digest"
)

const (
	// File is the workflow in use.
	File = "workflow.json"
	// RunsDir holds one file a run, numbered from 1.
	RunsDir = "runs"
)

var (
	stepID    = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,62}$`)
	paramName = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,62}$`)
	tableName = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,62}$`)
	reference = regexp.MustCompile(`\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}`)
)

var marshal = protojson.MarshalOptions{Multiline: true, Indent: "  "}
var unmarshal = protojson.UnmarshalOptions{DiscardUnknown: true}

// Digest is the digest of what a workflow does: everything but its version.
func Digest(w *studiov1.Workflow) (string, error) {
	body := proto.Clone(w).(*studiov1.Workflow)
	body.Version, body.Digest = 0, ""
	raw, err := protojson.Marshal(body)
	if err != nil {
		return "", err
	}
	return digest.OfJSON(raw)
}

// Problems are the reasons a workflow cannot be kept, as sentences; none when it can.
func Problems(w *studiov1.Workflow) []string {
	var out []string
	params := map[string]bool{}
	for _, p := range w.GetParameters() {
		switch {
		case !paramName.MatchString(p.GetName()):
			out = append(out, fmt.Sprintf("The parameter name %q must be letters, digits and underscores.", p.GetName()))
		case params[p.GetName()]:
			out = append(out, fmt.Sprintf("There are two parameters named %q.", p.GetName()))
		}
		params[p.GetName()] = true
		if p.GetKind() == studiov1.ParameterKind_PARAMETER_KIND_UNSPECIFIED {
			out = append(out, fmt.Sprintf("The parameter %q has no kind.", p.GetName()))
		}
	}
	refs := func(step, text string) {
		for _, m := range reference.FindAllStringSubmatch(text, -1) {
			if !params[m[1]] {
				out = append(out, fmt.Sprintf("Step %q refers to {{%s}}, which is not a parameter.", step, m[1]))
			}
		}
	}
	if a := w.GetAlerts(); a != nil && (a.GetWaiting() || a.GetFailed()) && !tableName.MatchString(a.GetConnection()) {
		out = append(out, "The alerts name no webhook connection to send to.")
	}
	seen := map[string]bool{}
	for _, s := range w.GetSteps() {
		id := s.GetId()
		switch {
		case !stepID.MatchString(id):
			out = append(out, fmt.Sprintf("The step id %q must be lower case letters, digits and hyphens.", id))
		case seen[id]:
			out = append(out, fmt.Sprintf("There are two steps with the id %q.", id))
		}
		seen[id] = true
		if strings.TrimSpace(s.GetTitle()) == "" {
			out = append(out, fmt.Sprintf("Step %q has no title.", id))
		}
		switch k := s.GetKind().(type) {
		case *studiov1.Step_Import:
			if k.Import.GetFile() == "" {
				out = append(out, fmt.Sprintf("Step %q names no file.", id))
			}
			if !tableName.MatchString(k.Import.GetTable()) {
				out = append(out, fmt.Sprintf("Step %q: %q is not a table name.", id, k.Import.GetTable()))
			}
			if k.Import.GetMode() == studiov1.ImportMode_IMPORT_MODE_UNSPECIFIED {
				out = append(out, fmt.Sprintf("Step %q does not say whether to replace the table's rows or add to them.", id))
			}
			refs(id, k.Import.GetFile())
		case *studiov1.Step_Sql:
			if strings.TrimSpace(k.Sql.GetStatements()) == "" {
				out = append(out, fmt.Sprintf("Step %q has no statement.", id))
			}
			if c := k.Sql.GetConnection(); c != "" && !tableName.MatchString(c) {
				out = append(out, fmt.Sprintf("Step %q: %q is not the name of a connection.", id, c))
			}
		case *studiov1.Step_Agent:
			if strings.TrimSpace(k.Agent.GetInstructions()) == "" {
				out = append(out, fmt.Sprintf("Step %q gives the agent no instructions.", id))
			}
			refs(id, k.Agent.GetInstructions())
		case *studiov1.Step_Review:
			if strings.TrimSpace(k.Review.GetQuestion()) == "" {
				out = append(out, fmt.Sprintf("Step %q asks the person nothing.", id))
			}
		case *studiov1.Step_Fetch:
			if !tableName.MatchString(k.Fetch.GetConnection()) {
				out = append(out, fmt.Sprintf("Step %q names no connection to read from.", id))
			}
			switch {
			case k.Fetch.GetSql() != "" && k.Fetch.GetPath() != "":
				out = append(out, fmt.Sprintf("Step %q gives both a path and a query; an API takes a path, Teradata a query.", id))
			case k.Fetch.GetSql() != "":
				if err := teradata.ReadOnly(k.Fetch.GetSql()); err != nil {
					out = append(out, fmt.Sprintf("Step %q: %s.", id, err))
				}
			case !strings.HasPrefix(k.Fetch.GetPath(), "/"):
				out = append(out, fmt.Sprintf("Step %q: the path must start with /.", id))
			}
			if !tableName.MatchString(k.Fetch.GetTable()) {
				out = append(out, fmt.Sprintf("Step %q: %q is not a table name.", id, k.Fetch.GetTable()))
			}
			if k.Fetch.GetMode() == studiov1.ImportMode_IMPORT_MODE_UNSPECIFIED {
				out = append(out, fmt.Sprintf("Step %q does not say whether to replace the table's rows or add to them.", id))
			}
			refs(id, k.Fetch.GetPath())
		case *studiov1.Step_Service:
			if !tableName.MatchString(strings.ReplaceAll(k.Service.GetService(), "-", "_")) {
				out = append(out, fmt.Sprintf("Step %q names no service.", id))
			}
			if path := k.Service.GetPath(); path != "" && (!strings.HasPrefix(path, "/") || strings.ContainsAny(path, "?# ") || strings.Contains(path, "..")) {
				out = append(out, fmt.Sprintf("Step %q: the path %q must start with / and be a plain path.", id, path))
			}
			if table := k.Service.GetTable(); table != "" {
				if !tableName.MatchString(table) {
					out = append(out, fmt.Sprintf("Step %q: %q is not a table name.", id, table))
				}
				if k.Service.GetMode() == studiov1.ImportMode_IMPORT_MODE_UNSPECIFIED {
					out = append(out, fmt.Sprintf("Step %q does not say whether to replace the table's rows or add to them.", id))
				}
			}
		case *studiov1.Step_Passages:
			if !tableName.MatchString(k.Passages.GetTable()) {
				out = append(out, fmt.Sprintf("Step %q: %q is not a table name.", id, k.Passages.GetTable()))
			}
			if k.Passages.GetMode() == studiov1.ImportMode_IMPORT_MODE_UNSPECIFIED {
				out = append(out, fmt.Sprintf("Step %q does not say whether to read every document again or only new ones.", id))
			}
			if c := k.Passages.GetChars(); c != 0 && (c < documents.MinChars || c > documents.MaxChars) {
				out = append(out, fmt.Sprintf("Step %q: a passage is from %d to %d characters.", id, documents.MinChars, documents.MaxChars))
			}
			if strings.ContainsAny(k.Passages.GetFiles(), "/\\") {
				out = append(out, fmt.Sprintf("Step %q: the pattern is on a file's name, with no folder.", id))
			}
			refs(id, k.Passages.GetFiles())
		case *studiov1.Step_Mcp:
			if !tableName.MatchString(k.Mcp.GetConnection()) {
				out = append(out, fmt.Sprintf("Step %q names no MCP connection.", id))
			}
			if strings.TrimSpace(k.Mcp.GetTool()) == "" {
				out = append(out, fmt.Sprintf("Step %q names no tool.", id))
			}
			if text := strings.TrimSpace(k.Mcp.GetArguments()); text != "" {
				var args map[string]any
				if err := json.Unmarshal([]byte(text), &args); err != nil {
					out = append(out, fmt.Sprintf("Step %q: the arguments are not a JSON object.", id))
				}
			}
			if table := k.Mcp.GetTable(); table != "" {
				if !tableName.MatchString(table) {
					out = append(out, fmt.Sprintf("Step %q: %q is not a table name.", id, table))
				}
				if k.Mcp.GetMode() == studiov1.ImportMode_IMPORT_MODE_UNSPECIFIED {
					out = append(out, fmt.Sprintf("Step %q does not say whether to replace the table's rows or add to them.", id))
				}
			}
			refs(id, k.Mcp.GetArguments())
		case *studiov1.Step_Gate:
			if strings.TrimSpace(k.Gate.GetSql()) == "" {
				out = append(out, fmt.Sprintf("Step %q has no query to decide by.", id))
			}
			if k.Gate.GetStopWhen() == studiov1.GateWhen_GATE_WHEN_UNSPECIFIED {
				out = append(out, fmt.Sprintf("Step %q does not say whether the run stops when the query has no rows or when it has any.", id))
			}
		case *studiov1.Step_Notify:
			if !tableName.MatchString(k.Notify.GetConnection()) {
				out = append(out, fmt.Sprintf("Step %q names no webhook connection to send to.", id))
			}
			if strings.TrimSpace(k.Notify.GetMessage()) == "" {
				out = append(out, fmt.Sprintf("Step %q has no message.", id))
			}
			if strings.TrimSpace(k.Notify.GetSql()) == "" {
				refs(id, k.Notify.GetMessage())
			}
		case *studiov1.Step_Profile:
			if c := k.Profile.GetConnection(); c != "" && !tableName.MatchString(c) {
				out = append(out, fmt.Sprintf("Step %q: %q is not the name of a connection.", id, c))
			}
			if _, err := teradata.Quote(k.Profile.GetTable()); err != nil || (k.Profile.GetConnection() == "" && !tableName.MatchString(k.Profile.GetTable())) {
				out = append(out, fmt.Sprintf("Step %q: %q is not a table name.", id, k.Profile.GetTable()))
			}
			if !tableName.MatchString(k.Profile.GetInto()) {
				out = append(out, fmt.Sprintf("Step %q: %q is not a table name to write the measures to.", id, k.Profile.GetInto()))
			}
		case *studiov1.Step_Compare:
			for _, side := range []*studiov1.CompareSide{k.Compare.GetLeft(), k.Compare.GetRight()} {
				switch {
				case strings.TrimSpace(side.GetSql()) == "":
					out = append(out, fmt.Sprintf("Step %q needs two queries to compare.", id))
				case side.GetConnection() != "" && !tableName.MatchString(side.GetConnection()):
					out = append(out, fmt.Sprintf("Step %q: %q is not the name of a connection.", id, side.GetConnection()))
				case side.GetConnection() != "":
					if err := teradata.ReadOnly(side.GetSql()); err != nil {
						out = append(out, fmt.Sprintf("Step %q: %s.", id, err))
					}
				}
			}
			if len(k.Compare.GetKeys()) == 0 {
				out = append(out, fmt.Sprintf("Step %q names no key column to match the two sides by.", id))
			}
			for _, key := range k.Compare.GetKeys() {
				if !tableName.MatchString(key) {
					out = append(out, fmt.Sprintf("Step %q: %q is not a column name.", id, key))
				}
			}
			if !tableName.MatchString(k.Compare.GetInto()) {
				out = append(out, fmt.Sprintf("Step %q: %q is not a table name to write the differences to.", id, k.Compare.GetInto()))
			}
			if k.Compare.GetTolerance() < 0 {
				out = append(out, fmt.Sprintf("Step %q: the tolerance cannot be below zero.", id))
			}
		case *studiov1.Step_Copy:
			if strings.TrimSpace(k.Copy.GetSql()) == "" {
				out = append(out, fmt.Sprintf("Step %q has no query to copy the rows of.", id))
			}
			if !tableName.MatchString(k.Copy.GetConnection()) {
				out = append(out, fmt.Sprintf("Step %q names no connection to copy to.", id))
			}
			if _, err := teradata.Quote(k.Copy.GetTable()); err != nil {
				out = append(out, fmt.Sprintf("Step %q: %q is not a table name.", id, k.Copy.GetTable()))
			}
			if k.Copy.GetMode() == studiov1.ImportMode_IMPORT_MODE_UNSPECIFIED {
				out = append(out, fmt.Sprintf("Step %q does not say whether to replace the table's rows or add to them.", id))
			}
		default:
			out = append(out, fmt.Sprintf("Step %q has no kind.", id))
		}
	}
	return out
}

// Read returns the workflow in a project's folder; one with no steps when none was written.
func Read(dir string) (*studiov1.Workflow, error) {
	raw, err := os.ReadFile(filepath.Join(dir, File))
	if errors.Is(err, fs.ErrNotExist) {
		return &studiov1.Workflow{}, nil
	}
	if err != nil {
		return nil, err
	}
	w := &studiov1.Workflow{}
	if err := unmarshal.Unmarshal(raw, w); err != nil {
		return nil, fmt.Errorf("%s cannot be read: %w", File, err)
	}
	return w, nil
}

// Write keeps a workflow as the next version and returns it with its version and digest set.
func Write(dir string, w *studiov1.Workflow) (*studiov1.Workflow, error) {
	current, err := Read(dir)
	if err != nil {
		return nil, err
	}
	out := proto.Clone(w).(*studiov1.Workflow)
	out.Version = current.GetVersion() + 1
	if out.Digest, err = Digest(out); err != nil {
		return nil, err
	}
	raw, err := marshal.Marshal(out)
	if err != nil {
		return nil, err
	}
	return out, writeAtomic(filepath.Join(dir, File), raw)
}

func runPath(dir string, number uint32) string {
	return filepath.Join(dir, RunsDir, fmt.Sprintf("%04d.json", number))
}

// WriteRun keeps a run.
func WriteRun(dir string, r *studiov1.Run) error {
	raw, err := marshal.Marshal(r)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Join(dir, RunsDir), 0o755); err != nil {
		return err
	}
	return writeAtomic(runPath(dir, r.GetNumber()), raw)
}

// ReadRun returns one run.
func ReadRun(dir string, number uint32) (*studiov1.Run, error) {
	raw, err := os.ReadFile(runPath(dir, number))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("there is no run %d", number)
	}
	if err != nil {
		return nil, err
	}
	r := &studiov1.Run{}
	if err := unmarshal.Unmarshal(raw, r); err != nil {
		return nil, fmt.Errorf("run %d cannot be read: %w", number, err)
	}
	return r, nil
}

// Runs returns a project's runs, newest first.
func Runs(dir string) ([]*studiov1.Run, error) {
	entries, err := os.ReadDir(filepath.Join(dir, RunsDir))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var out []*studiov1.Run
	for _, e := range entries {
		var n uint32
		if _, err := fmt.Sscanf(e.Name(), "%04d.json", &n); err != nil || n == 0 {
			continue
		}
		r, err := ReadRun(dir, n)
		if err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].GetNumber() > out[j].GetNumber() })
	return out, nil
}

func writeAtomic(path string, data []byte) error {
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
