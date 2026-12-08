package workflow

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/structpb"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// TriggersFile is what a project's triggers have done: when each last
// started a run, and which files each has seen. It is why a file starts one
// run and a day's schedule one run, across a restart.
const TriggersFile = "triggers.json"

var clockTime = regexp.MustCompile(`^([01][0-9]|2[0-3]):([0-5][0-9])$`)

// triggerProblems are the reasons a workflow's triggers cannot be kept.
func triggerProblems(w *studiov1.Workflow) []string {
	var out []string
	params := map[string]*studiov1.Parameter{}
	for _, p := range w.GetParameters() {
		params[p.GetName()] = p
	}
	seen := map[string]bool{}
	for _, t := range w.GetTriggers() {
		id := t.GetId()
		switch {
		case !stepID.MatchString(id):
			out = append(out, fmt.Sprintf("The trigger id %q must be lower case letters, digits and hyphens.", id))
		case seen[id]:
			out = append(out, fmt.Sprintf("There are two triggers with the id %q.", id))
		}
		seen[id] = true
		given := map[string]bool{}
		for name := range t.GetParameters().GetFields() {
			given[name] = true
			if params[name] == nil {
				out = append(out, fmt.Sprintf("Trigger %q gives a value for %q, which is not a parameter.", id, name))
			}
		}
		switch k := t.GetKind().(type) {
		case *studiov1.Trigger_Schedule:
			every, at := k.Schedule.GetEveryMinutes(), k.Schedule.GetAt()
			switch {
			case (every == 0) == (at == ""):
				out = append(out, fmt.Sprintf("Trigger %q must say either every how many minutes or at what time of day, not both.", id))
			case at != "" && !clockTime.MatchString(at):
				out = append(out, fmt.Sprintf("Trigger %q: %q is not a time of day; write it as 09:30.", id, at))
			}
			for _, d := range k.Schedule.GetWeekdays() {
				if d > 6 {
					out = append(out, fmt.Sprintf("Trigger %q: a weekday is 0 for Sunday to 6 for Saturday.", id))
				}
			}
		case *studiov1.Trigger_File:
			if name := k.File.GetParameter(); name != "" {
				given[name] = true
				if p := params[name]; p == nil || p.GetKind() != studiov1.ParameterKind_PARAMETER_KIND_FILE {
					out = append(out, fmt.Sprintf("Trigger %q gives the file's name to %q, which is not a file parameter.", id, name))
				}
			}
		default:
			out = append(out, fmt.Sprintf("Trigger %q has no kind.", id))
		}
		// A run nobody is there to fill in must have everything it needs.
		for _, p := range w.GetParameters() {
			if p.GetRequired() && p.GetDefaultValue() == "" && !given[p.GetName()] {
				out = append(out, fmt.Sprintf("Trigger %q gives no value for %q, which a run needs.", id, p.GetName()))
			}
		}
	}
	return out
}

// triggerState is TriggersFile.
type triggerState struct {
	// Last is when each trigger last started a run, or was first seen.
	Last map[string]time.Time `json:"last,omitempty"`
	// Files are the files each file trigger has dealt with, with the size and time each had.
	Files map[string]map[string]string `json:"files,omitempty"`
}

func readTriggerState(dir string) *triggerState {
	s := &triggerState{}
	if raw, err := os.ReadFile(filepath.Join(dir, TriggersFile)); err == nil {
		_ = json.Unmarshal(raw, s)
	}
	if s.Last == nil {
		s.Last = map[string]time.Time{}
	}
	if s.Files == nil {
		s.Files = map[string]map[string]string{}
	}
	return s
}

func writeTriggerState(dir string, s *triggerState) error {
	raw, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	return writeAtomic(filepath.Join(dir, TriggersFile), raw)
}

// matches says whether a file name fits a pattern in which * stands for any run of characters.
func matches(pattern, name string) bool {
	if pattern == "" {
		return true
	}
	parts := strings.Split(pattern, "*")
	for i, p := range parts {
		parts[i] = regexp.QuoteMeta(p)
	}
	ok, _ := regexp.MatchString("(?i)^"+strings.Join(parts, ".*")+"$", name)
	return ok
}

// due says whether a schedule should start a run now, given when it last did.
func due(s *studiov1.ScheduleTrigger, last, now time.Time) bool {
	if every := s.GetEveryMinutes(); every > 0 {
		return !now.Before(last.Add(time.Duration(every) * time.Minute))
	}
	m := clockTime.FindStringSubmatch(s.GetAt())
	if m == nil {
		return false
	}
	var hour, minute int
	fmt.Sscanf(m[1], "%d", &hour)
	fmt.Sscanf(m[2], "%d", &minute)
	at := time.Date(now.Year(), now.Month(), now.Day(), hour, minute, 0, 0, now.Location())
	if now.Before(at) || !last.Before(at) {
		return false
	}
	if days := s.GetWeekdays(); len(days) > 0 {
		for _, d := range days {
			if time.Weekday(d) == now.Weekday() {
				return true
			}
		}
		return false
	}
	return true
}

// Watch starts runs for the triggers of every project in the workspace, looking every interval, until ctx ends.
func (m *Manager) Watch(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			m.Tick(ctx)
		}
	}
}

// Tick looks once at every project's triggers and starts the runs that are due.
func (m *Manager) Tick(ctx context.Context) {
	projects, err := m.rt.Store.List()
	if err != nil {
		return
	}
	for _, p := range projects {
		m.tick(ctx, p)
	}
}

func (m *Manager) tick(ctx context.Context, p *project.Manifest) {
	dir, err := m.rt.Store.Dir(p.ID)
	if err != nil {
		return
	}
	w, err := Read(dir)
	if err != nil || len(w.GetTriggers()) == 0 {
		return
	}
	now := m.now()
	state := readTriggerState(dir)
	changed := false
	for _, t := range w.GetTriggers() {
		id := t.GetId()
		switch k := t.GetKind().(type) {
		case *studiov1.Trigger_Schedule:
			last, known := state.Last[id]
			if !t.GetEnabled() {
				// Off: forget it, so that turning it on counts from then and never starts a run for time already past.
				if known {
					delete(state.Last, id)
					changed = true
				}
				continue
			}
			if !known {
				state.Last[id], changed = now, true
				continue
			}
			if !due(k.Schedule, last, now) {
				continue
			}
			state.Last[id], changed = now, true
			m.fire(ctx, p.ID, t, "schedule", t.GetParameters())
		case *studiov1.Trigger_File:
			files := m.files(p.ID, k.File.GetPattern())
			seen, known := state.Files[id]
			if !t.GetEnabled() {
				if known {
					delete(state.Files, id)
					changed = true
				}
				continue
			}
			if !known {
				// Files that are there when the trigger is turned on start nothing.
				state.Files[id], changed = files, true
				continue
			}
			names := make([]string, 0, len(files))
			for name := range files {
				names = append(names, name)
			}
			sort.Strings(names)
			for _, name := range names {
				mark := files[name]
				if seen[name] == mark {
					continue
				}
				// A file still being written changes between two looks; wait until it has not.
				key := p.ID + "/" + id + "/" + name
				m.mu.Lock()
				settled := m.pending[key] == mark
				m.pending[key] = mark
				busy := m.live[p.ID] != nil
				m.mu.Unlock()
				if !settled || busy {
					continue // one run at a time: the file waits for the next look
				}
				parameters := proto.Clone(t.GetParameters()).(*structpb.Struct)
				if parameter := k.File.GetParameter(); parameter != "" {
					if parameters == nil {
						parameters = &structpb.Struct{}
					}
					if parameters.Fields == nil {
						parameters.Fields = map[string]*structpb.Value{}
					}
					parameters.Fields[parameter] = structpb.NewStringValue(name)
				}
				seen[name], changed = mark, true
				m.mu.Lock()
				delete(m.pending, key)
				m.mu.Unlock()
				m.fire(ctx, p.ID, t, "a new file", parameters)
				break // the next file gets its own run, at a later look
			}
			for name := range seen {
				if _, there := files[name]; !there {
					delete(seen, name)
					changed = true
				}
			}
		}
	}
	// Forget triggers the workflow no longer has.
	have := map[string]bool{}
	for _, t := range w.GetTriggers() {
		have[t.GetId()] = true
	}
	for id := range state.Last {
		if !have[id] {
			delete(state.Last, id)
			changed = true
		}
	}
	for id := range state.Files {
		if !have[id] {
			delete(state.Files, id)
			changed = true
		}
	}
	if changed {
		_ = writeTriggerState(dir, state)
	}
}

// files are the files of a project's imports folder that fit a pattern, each with its size and time.
func (m *Manager) files(id, pattern string) map[string]string {
	out := map[string]string{}
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return out
	}
	entries, _ := os.ReadDir(filepath.Join(dir, project.ImportsDir))
	for _, e := range entries {
		info, err := e.Info()
		if err != nil || e.IsDir() || strings.HasPrefix(e.Name(), ".") || !matches(pattern, e.Name()) {
			continue
		}
		out[e.Name()] = fmt.Sprintf("%d:%d", info.Size(), info.ModTime().UnixNano())
	}
	return out
}

// fire starts a run for a trigger and writes down that it did, or why it could not.
func (m *Manager) fire(ctx context.Context, id string, t *studiov1.Trigger, by string, parameters *structpb.Struct) {
	ctx = studio.WithActor(ctx, by)
	subject := "trigger " + t.GetId()
	run, err := m.Start(ctx, id, parameters)
	switch {
	case errors.Is(err, ErrBusy):
		m.rt.Audit(ctx, id, "trigger.skipped", subject, "A run was already going.", "")
	case err != nil:
		m.rt.Audit(ctx, id, "trigger.failed", subject, sentence(err), "")
	default:
		m.rt.Audit(ctx, id, "trigger.fired", subject, fmt.Sprintf("Started run %d.", run.GetNumber()), "")
	}
}
