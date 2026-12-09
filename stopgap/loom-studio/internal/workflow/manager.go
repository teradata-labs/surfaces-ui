package workflow

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/structpb"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/digest"
	"github.com/teradata-labs/loom-studio/internal/documents"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// Result is what an agent did with a step's instructions.
type Result struct {
	// Text is the agent's last words about what it did.
	Text string
	// Session is where the agent's server keeps the turn and its tool calls.
	Session string
	// By names the agent and its model.
	By string
}

// Agent does an agent step. It is given the project and the instructions,
// works with Studio's tools, and returns when it has finished.
type Agent interface {
	Do(ctx context.Context, projectID, instructions string) (Result, error)
}

// Services calls one of the project's own programs. It starts a service that a person approved and that
// is not running, and refuses one that no person approved.
type Services interface {
	Call(ctx context.Context, projectID, name, path string, body any) ([]byte, error)
}

// MaxServiceRows is the most rows a step hands to a service, or takes back from one, in one call.
const MaxServiceRows = 100_000

// ErrBusy is returned when a run is asked for while another is going.
var ErrBusy = errors.New("a run is already going")

// Manager runs the workflows of a workspace. One run goes at a time in a project.
type Manager struct {
	rt    *studio.Runtime
	agent func() Agent
	now   func() time.Time
	// services runs service steps; nil refuses them.
	services Services

	mu   sync.Mutex
	live map[string]*liveRun // by project
	// alerts counts messages being sent beside runs.
	alerts sync.WaitGroup
	// pending is a new file a trigger saw once, with its size and time, waiting to be seen unchanged.
	pending map[string]string
}

type liveRun struct {
	number uint32
	cancel context.CancelFunc
	answer chan answer
	done   chan struct{}
}

type answer struct {
	step, digest, by, reason string
	approve                  bool
	result                   chan error
}

// SetClock replaces the manager's clock, for tests.
func (m *Manager) SetClock(now func() time.Time) { m.now = now }

// NewManager makes a manager. agent returns the agent to use for agent
// steps, or nil when none is connected; it is asked at each step, because
// the agent's server may start after Studio.
func NewManager(rt *studio.Runtime, agent func() Agent) *Manager {
	if agent == nil {
		agent = func() Agent { return nil }
	}
	return &Manager{rt: rt, agent: agent, now: time.Now, live: map[string]*liveRun{}, pending: map[string]string{}}
}

// SetServices gives the manager what runs a service step.
func (m *Manager) SetServices(s Services) { m.services = s }

func (m *Manager) stamp() string { return m.now().UTC().Format(time.RFC3339) }

// Workflow returns a project's workflow.
func (m *Manager) Workflow(id string) (*studiov1.Workflow, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	return Read(dir)
}

// Refused is a workflow that cannot be kept, with the reasons.
type Refused struct{ Problems []string }

func (e *Refused) Error() string {
	return "The workflow was not saved. " + strings.Join(e.Problems, " ")
}

// Save keeps a new version of a project's workflow.
func (m *Manager) Save(ctx context.Context, id string, w *studiov1.Workflow, note string) (*studiov1.Workflow, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	if problems := append(Problems(w), triggerProblems(w)...); len(problems) > 0 {
		return nil, &Refused{Problems: problems}
	}
	saved, err := Write(dir, w)
	if err != nil {
		return nil, err
	}
	summary := fmt.Sprintf("%d steps", len(saved.GetSteps()))
	if note != "" {
		summary += ": " + note
	}
	m.rt.Audit(ctx, id, "workflow.saved", fmt.Sprintf("version %d", saved.GetVersion()), summary, saved.GetDigest())
	m.publish(id, &studiov1.WatchResponse{Event: &studiov1.WatchResponse_WorkflowChanged{WorkflowChanged: &studiov1.WorkflowChanged{Version: saved.GetVersion()}}})
	return saved, nil
}

func (m *Manager) publish(id string, event *studiov1.WatchResponse) {
	if p, err := m.rt.Project(id); err == nil {
		p.Hub.Publish(event)
	}
}

// Runs returns a project's runs, newest first. A run that was going when
// Studio last stopped is marked failed: its steps are not picked up again.
func (m *Manager) Runs(id string) ([]*studiov1.Run, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	runs, err := Runs(dir)
	if err != nil {
		return nil, err
	}
	for i, r := range runs {
		if !going(r.GetState()) {
			continue
		}
		// A run that looks as if it is going either is, or was left so when Studio stopped. Which it is can only be
		// told with the lock held and the file read again: a run that ended a moment ago wrote its end before it
		// stopped being live, and what was read above may be from before that.
		m.mu.Lock()
		live := m.live[id]
		if live != nil && live.number == r.GetNumber() {
			m.mu.Unlock()
			continue
		}
		fresh, err := ReadRun(dir, r.GetNumber())
		if err == nil && going(fresh.GetState()) {
			m.abandon(fresh)
			err = WriteRun(dir, fresh)
		}
		m.mu.Unlock()
		if err != nil {
			return nil, err
		}
		runs[i] = fresh
	}
	return runs, nil
}

// Run returns one run.
func (m *Manager) Run(id string, number uint32) (*studiov1.Run, error) {
	runs, err := m.Runs(id)
	if err != nil {
		return nil, err
	}
	for _, r := range runs {
		if r.GetNumber() == number {
			return r, nil
		}
	}
	return nil, fmt.Errorf("there is no run %d", number)
}

func going(s studiov1.RunState) bool {
	return s == studiov1.RunState_RUN_STATE_PENDING || s == studiov1.RunState_RUN_STATE_RUNNING || s == studiov1.RunState_RUN_STATE_WAITING
}

func (m *Manager) abandon(r *studiov1.Run) {
	const why = "Studio stopped while this run was going."
	for _, s := range r.GetSteps() {
		switch {
		case s.GetState() == studiov1.RunState_RUN_STATE_PENDING:
			s.State = studiov1.RunState_RUN_STATE_SKIPPED
		case going(s.GetState()):
			s.State, s.Error, s.EndedAt = studiov1.RunState_RUN_STATE_FAILED, why, m.stamp()
		}
	}
	r.State, r.EndedAt = studiov1.RunState_RUN_STATE_FAILED, m.stamp()
}

// values resolves a run's parameters to text, with defaults, and refuses a missing or wrong one.
func (m *Manager) values(id string, w *studiov1.Workflow, given *structpb.Struct) (map[string]string, *structpb.Struct, error) {
	out := map[string]string{}
	kept := &structpb.Struct{Fields: map[string]*structpb.Value{}}
	known := map[string]bool{}
	for _, p := range w.GetParameters() {
		known[p.GetName()] = true
		text := p.GetDefaultValue()
		if v, ok := given.GetFields()[p.GetName()]; ok {
			switch k := v.GetKind().(type) {
			case *structpb.Value_StringValue:
				text = k.StringValue
			case *structpb.Value_NumberValue:
				text = strconv.FormatFloat(k.NumberValue, 'f', -1, 64)
			case *structpb.Value_NullValue:
			default:
				return nil, nil, fmt.Errorf("the parameter %q must be text or a number", p.GetName())
			}
		}
		label := p.GetLabel()
		if label == "" {
			label = p.GetName()
		}
		if text == "" {
			if p.GetRequired() {
				return nil, nil, fmt.Errorf("%s is needed to run this", label)
			}
			continue
		}
		switch p.GetKind() {
		case studiov1.ParameterKind_PARAMETER_KIND_NUMBER:
			if _, err := strconv.ParseFloat(text, 64); err != nil {
				return nil, nil, fmt.Errorf("%s must be a number", label)
			}
		case studiov1.ParameterKind_PARAMETER_KIND_FILE:
			if _, err := m.rt.Store.ImportPath(id, text); err != nil {
				return nil, nil, err
			}
		}
		out[p.GetName()] = text
		kept.Fields[p.GetName()] = structpb.NewStringValue(text)
	}
	for name := range given.GetFields() {
		if !known[name] {
			return nil, nil, fmt.Errorf("this workflow has no parameter %q", name)
		}
	}
	return out, kept, nil
}

func fill(text string, values map[string]string) string {
	return reference.ReplaceAllStringFunc(text, func(ref string) string {
		return values[reference.FindStringSubmatch(ref)[1]]
	})
}

// Start starts a run of a project's workflow and returns it at once.
func (m *Manager) Start(ctx context.Context, id string, parameters *structpb.Struct) (*studiov1.Run, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	w, err := Read(dir)
	if err != nil {
		return nil, err
	}
	if len(w.GetSteps()) == 0 {
		return nil, errors.New("this project's workflow has no steps yet")
	}
	values, kept, err := m.values(id, w, parameters)
	if err != nil {
		return nil, err
	}
	return m.start(ctx, id, dir, w, values, kept, "")
}

// StartOnce starts a one-off run of steps that are not the project's
// workflow: setting something up, putting something right. Every step
// waits for a person, whatever its kind, and the run is kept and audited
// like any other. It takes no parameters.
func (m *Manager) StartOnce(ctx context.Context, id, title string, steps []*studiov1.Step) (*studiov1.Run, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	title = strings.TrimSpace(title)
	if title == "" {
		return nil, errors.New("say what this one-off run is for")
	}
	w := &studiov1.Workflow{Title: title}
	for _, s := range steps {
		step := proto.Clone(s).(*studiov1.Step)
		step.Approval = true
		w.Steps = append(w.Steps, step)
	}
	if len(w.GetSteps()) == 0 {
		return nil, errors.New("a one-off run needs at least one step")
	}
	if problems := Problems(w); len(problems) > 0 {
		return nil, &Refused{Problems: problems}
	}
	if w.Digest, err = Digest(w); err != nil {
		return nil, err
	}
	return m.start(ctx, id, dir, w, map[string]string{}, &structpb.Struct{}, title)
}

func (m *Manager) start(ctx context.Context, id, dir string, w *studiov1.Workflow, values map[string]string, kept *structpb.Struct, once string) (*studiov1.Run, error) {
	earlier, err := m.Runs(id)
	if err != nil {
		return nil, err
	}

	m.mu.Lock()
	if l := m.live[id]; l != nil {
		m.mu.Unlock()
		return nil, fmt.Errorf("%w: run %d. Wait for it, or cancel it", ErrBusy, l.number)
	}
	run := &studiov1.Run{
		Number: uint32(len(earlier) + 1), State: studiov1.RunState_RUN_STATE_RUNNING,
		StartedBy: studio.Actor(ctx), StartedAt: m.stamp(),
		WorkflowVersion: w.GetVersion(), WorkflowDigest: w.GetDigest(), Parameters: kept, Once: once,
	}
	if len(earlier) > 0 {
		run.Number = earlier[0].GetNumber() + 1
	}
	for _, s := range w.GetSteps() {
		run.Steps = append(run.Steps, &studiov1.StepRun{StepId: s.GetId(), Title: s.GetTitle(), State: studiov1.RunState_RUN_STATE_PENDING})
	}
	runCtx, cancel := context.WithCancel(studio.WithActor(context.Background(), studio.Actor(ctx)))
	l := &liveRun{number: run.GetNumber(), cancel: cancel, answer: make(chan answer), done: make(chan struct{})}
	m.live[id] = l
	m.mu.Unlock()

	if err := WriteRun(dir, run); err != nil {
		m.mu.Lock()
		delete(m.live, id)
		m.mu.Unlock()
		cancel()
		return nil, err
	}
	subject := fmt.Sprintf("run %d", run.GetNumber())
	started := fmt.Sprintf("workflow version %d, %d steps", w.GetVersion(), len(w.GetSteps()))
	if once != "" {
		started = fmt.Sprintf("one-off, %d steps: %s", len(w.GetSteps()), once)
	}
	m.rt.Audit(ctx, id, "run.started", subject, started, w.GetDigest())
	first := proto.Clone(run).(*studiov1.Run)
	go m.execute(runCtx, id, dir, w, run, values, l)
	return first, nil
}

// Wait blocks until a project's run has finished; at once when none is going.
func (m *Manager) Wait(id string) {
	m.mu.Lock()
	l := m.live[id]
	m.mu.Unlock()
	if l != nil {
		<-l.done
	}
	m.alerts.Wait()
}

// Cancel stops a run before its next step.
func (m *Manager) Cancel(ctx context.Context, id string, number uint32) (*studiov1.Run, error) {
	m.mu.Lock()
	l := m.live[id]
	m.mu.Unlock()
	if l == nil || l.number != number {
		return nil, fmt.Errorf("run %d is not going", number)
	}
	m.rt.Audit(ctx, id, "run.cancelled", fmt.Sprintf("run %d", number), "", "")
	l.cancel()
	<-l.done
	return m.Run(id, number)
}

// Answer is a person's answer to the step a run is waiting on.
func (m *Manager) Answer(ctx context.Context, id string, number uint32, step, digest string, approve bool, reason string) (*studiov1.Run, error) {
	m.mu.Lock()
	l := m.live[id]
	m.mu.Unlock()
	if l == nil || l.number != number {
		return nil, fmt.Errorf("run %d is not waiting for an answer", number)
	}
	a := answer{step: step, digest: digest, by: studio.Actor(ctx), reason: strings.TrimSpace(reason), approve: approve, result: make(chan error, 1)}
	select {
	case l.answer <- a:
	case <-l.done:
		return nil, fmt.Errorf("run %d has ended", number)
	case <-time.After(2 * time.Second):
		return nil, fmt.Errorf("run %d is not waiting for an answer", number)
	}
	if err := <-a.result; err != nil {
		return nil, err
	}
	return m.Run(id, number)
}

func (m *Manager) execute(ctx context.Context, id, dir string, w *studiov1.Workflow, run *studiov1.Run, values map[string]string, l *liveRun) {
	subject := fmt.Sprintf("run %d", run.GetNumber())
	save := func() {
		_ = WriteRun(dir, run)
		m.publish(id, &studiov1.WatchResponse{Event: &studiov1.WatchResponse_RunChanged{RunChanged: &studiov1.RunChanged{Number: run.GetNumber()}}})
	}
	end := studiov1.RunState_RUN_STATE_DONE
	stopped := false
	for i, step := range w.GetSteps() {
		sr := run.Steps[i]
		at := fmt.Sprintf("%s, step %s", subject, step.GetId())
		if stopped || end != studiov1.RunState_RUN_STATE_DONE {
			sr.State = studiov1.RunState_RUN_STATE_SKIPPED
			continue
		}
		if ctx.Err() != nil {
			end, sr.State = studiov1.RunState_RUN_STATE_CANCELLED, studiov1.RunState_RUN_STATE_SKIPPED
			continue
		}
		sr.StartedAt = m.stamp()
		_, review := step.GetKind().(*studiov1.Step_Review)
		_, leaves := step.GetKind().(*studiov1.Step_Copy)
		// Statements sent to a system outside the project change something Studio cannot put back.
		if sql, ok := step.GetKind().(*studiov1.Step_Sql); ok && sql.Sql.GetConnection() != "" {
			leaves = true
		}
		// A tool of someone else's server: a person approves unless the server says the tool only reads.
		// When the server cannot be asked, a person is asked.
		if call, ok := step.GetKind().(*studiov1.Step_Mcp); ok {
			leaves = true
			if tools, err := m.rt.MCPTools(ctx, id, call.Mcp.GetConnection()); err == nil {
				for _, t := range tools {
					if t.Name == call.Mcp.GetTool() && t.ReadOnly {
						leaves = false
					}
				}
			}
		}
		if step.GetApproval() || review || leaves {
			ask, err := m.ask(id, run.GetNumber(), w, step, values)
			if err != nil {
				sr.State, sr.Error, sr.EndedAt = studiov1.RunState_RUN_STATE_FAILED, sentence(err), m.stamp()
				end = studiov1.RunState_RUN_STATE_FAILED
				continue
			}
			sr.Ask, sr.State, run.State = ask, studiov1.RunState_RUN_STATE_WAITING, studiov1.RunState_RUN_STATE_WAITING
			save()
			m.rt.Audit(studio.WithActor(ctx, "Studio"), id, "step.waiting", at, ask.GetQuestion(), ask.GetDigest())
			if w.GetAlerts().GetWaiting() {
				m.alert(id, w, fmt.Sprintf("run %d is waiting for a person at the step \"%s\". Open Runs in Loom Studio to answer.", run.GetNumber(), step.GetTitle()))
			}
			approved, cancelled := m.wait(ctx, l, sr, ask)
			run.State = studiov1.RunState_RUN_STATE_RUNNING
			switch {
			case cancelled:
				sr.State, sr.EndedAt, end = studiov1.RunState_RUN_STATE_CANCELLED, m.stamp(), studiov1.RunState_RUN_STATE_CANCELLED
				continue
			case !approved:
				sr.State, sr.EndedAt, end = studiov1.RunState_RUN_STATE_REFUSED, m.stamp(), studiov1.RunState_RUN_STATE_REFUSED
				m.rt.Audit(studio.WithActor(ctx, sr.GetAnsweredBy()), id, "step.refused", at, sr.GetReason(), ask.GetDigest())
				continue
			}
			m.rt.Audit(studio.WithActor(ctx, sr.GetAnsweredBy()), id, "step.approved", at, sr.GetReason(), ask.GetDigest())
		}
		sr.State = studiov1.RunState_RUN_STATE_RUNNING
		save()
		summary, err := m.do(ctx, id, w, step, sr, values)
		sr.EndedAt = m.stamp()
		if err != nil {
			if ctx.Err() != nil {
				sr.State, end = studiov1.RunState_RUN_STATE_CANCELLED, studiov1.RunState_RUN_STATE_CANCELLED
				continue
			}
			var stop *stopHere
			if errors.As(err, &stop) {
				// Not a failure: there is nothing for the rest of the run to do.
				sr.State, sr.Summary, stopped = studiov1.RunState_RUN_STATE_DONE, stop.because, true
				m.rt.Audit(studio.WithActor(ctx, sr.GetDoneBy()), id, "run.stopped-early", at, stop.because, "")
				save()
				continue
			}
			sr.State, sr.Error, end = studiov1.RunState_RUN_STATE_FAILED, sentence(err), studiov1.RunState_RUN_STATE_FAILED
			m.rt.Audit(studio.WithActor(ctx, sr.GetDoneBy()), id, "step.failed", at, sr.GetError(), "")
			if w.GetAlerts().GetFailed() {
				m.alert(id, w, fmt.Sprintf("run %d failed at the step \"%s\". Open Runs in Loom Studio to see why.", run.GetNumber(), step.GetTitle()))
			}
			continue
		}
		sr.State, sr.Summary = studiov1.RunState_RUN_STATE_DONE, summary
		said := summary
		if _, agent := step.GetKind().(*studiov1.Step_Agent); agent {
			// What the agent said may quote what it read, and the audit trail holds no values.
			said = "The agent finished. What it said is kept with the run."
		}
		m.rt.Audit(studio.WithActor(ctx, sr.GetDoneBy()), id, "step.done", at, said, "")
		save()
	}
	run.State, run.EndedAt = end, m.stamp()
	_ = WriteRun(dir, run)
	m.mu.Lock()
	delete(m.live, id)
	m.mu.Unlock()
	save()
	m.rt.Audit(studio.WithActor(context.Background(), "Studio"), id, "run.ended", subject, strings.ToLower(strings.TrimPrefix(end.String(), "RUN_STATE_")), "")
	l.cancel()
	close(l.done)
}

// wait blocks until a person answers the step, with the digest of what they were shown, or the run is cancelled.
// stopHere is how a gate says the run ends at it, as done.
type stopHere struct{ because string }

func (s *stopHere) Error() string { return s.because }

// alert tells the workflow's webhook that a run needs someone. It is sent
// beside the run, which does not wait for it or fail with it; whether it
// arrived is in the audit trail. The message names the project, the run and
// the step, and nothing a row holds.
func (m *Manager) alert(id string, w *studiov1.Workflow, what string) {
	connection := w.GetAlerts().GetConnection()
	if connection == "" {
		return
	}
	title := id
	if p, err := m.rt.Store.Get(id); err == nil && p.Title != "" {
		title = p.Title
	}
	m.alerts.Add(1)
	go func() {
		defer m.alerts.Done()
		ctx := studio.WithActor(context.Background(), "Studio")
		if err := m.rt.Notify(ctx, id, connection, title+": "+what); err != nil {
			m.rt.Audit(ctx, id, "alert.failed", connection, sentence(err), "")
			return
		}
		m.rt.Audit(ctx, id, "alert.sent", connection, what, "")
	}()
}

func (m *Manager) wait(ctx context.Context, l *liveRun, sr *studiov1.StepRun, ask *studiov1.Ask) (approved, cancelled bool) {
	for {
		select {
		case <-ctx.Done():
			return false, true
		case a := <-l.answer:
			switch {
			case a.step != sr.GetStepId():
				a.result <- fmt.Errorf("the run is waiting on step %q, not %q", sr.GetStepId(), a.step)
				continue
			case a.digest != ask.GetDigest():
				a.result <- errors.New("what you were shown is not what this step would do now. Open the run again")
				continue
			}
			sr.AnsweredBy, sr.AnsweredAt, sr.Reason = a.by, m.stamp(), a.reason
			a.result <- nil
			return a.approve, false
		}
	}
}

// ask is what a person is shown before a step runs.
func (m *Manager) ask(id string, number uint32, w *studiov1.Workflow, step *studiov1.Step, values map[string]string) (*studiov1.Ask, error) {
	ask := &studiov1.Ask{}
	switch k := step.GetKind().(type) {
	case *studiov1.Step_Import:
		verb := "replacing the rows it has"
		if k.Import.GetMode() == studiov1.ImportMode_IMPORT_MODE_APPEND {
			verb = "adding to the rows it has"
		}
		ask.Question = fmt.Sprintf("Load %s into the table %s, %s?", fill(k.Import.GetFile(), values), k.Import.GetTable(), verb)
	case *studiov1.Step_Sql:
		ask.Question, ask.Sql = "Run these statements on the project's database?", k.Sql.GetStatements()
		if name := k.Sql.GetConnection(); name != "" {
			c, err := m.rt.Connection(id, name)
			if err != nil {
				return nil, err
			}
			// As text, not as a query for the window to run: these are for Teradata, not the project's database.
			ask.Question, ask.Sql = fmt.Sprintf("Run these statements inside Teradata (%s)?", c.Name), ""
			ask.Detail = fmt.Sprintf("%s\n\n%s is %s. Each statement is committed as it finishes, and Studio cannot undo it.", strings.TrimSpace(k.Sql.GetStatements()), c.Name, where(c))
		}
	case *studiov1.Step_Agent:
		ask.Question, ask.Detail = "Give the agent these instructions?", fill(k.Agent.GetInstructions(), values)
		if len(k.Agent.GetWrites()) > 0 {
			ask.Detail += "\n\nIt is expected to change: " + strings.Join(k.Agent.GetWrites(), ", ") + "."
		}
	case *studiov1.Step_Review:
		ask.Question, ask.Sql = k.Review.GetQuestion(), k.Review.GetSql()
	case *studiov1.Step_Fetch:
		ask.Question = fmt.Sprintf("Read %s from the API %s into the table %s?", fill(k.Fetch.GetPath(), values), k.Fetch.GetConnection(), k.Fetch.GetTable())
		if k.Fetch.GetSql() != "" {
			ask.Question = fmt.Sprintf("Bring the rows of this query out of Teradata (%s) into the table %s?", k.Fetch.GetConnection(), k.Fetch.GetTable())
			ask.Detail = strings.TrimSpace(k.Fetch.GetSql())
		}
	case *studiov1.Step_Service:
		ask.Question = fmt.Sprintf("Run the project's service %s?", k.Service.GetService())
		if k.Service.GetSql() != "" {
			ask.Question = fmt.Sprintf("Send the rows of this query to the project's service %s?", k.Service.GetService())
			ask.Sql = k.Service.GetSql()
		}
		ask.Detail = "The service is code kept in this project. It runs on this machine, only if a person read and approved it."
		if table := k.Service.GetTable(); table != "" {
			verb := "replacing the rows it has"
			if k.Service.GetMode() == studiov1.ImportMode_IMPORT_MODE_APPEND {
				verb = "adding to the rows it has"
			}
			ask.Detail += fmt.Sprintf(" The rows it answers are loaded into the table %s, %s.", table, verb)
		}
	case *studiov1.Step_Passages:
		which := "every document"
		if pattern := fill(k.Passages.GetFiles(), values); pattern != "" {
			which = "the documents named " + pattern
		}
		verb := "replacing the passages it has"
		if k.Passages.GetMode() == studiov1.ImportMode_IMPORT_MODE_APPEND {
			verb = "adding those of documents it has none of"
		}
		ask.Question = fmt.Sprintf("Read %s in the imports folder and load their text, cut into passages, into the table %s, %s?", which, k.Passages.GetTable(), verb)
	case *studiov1.Step_Mcp:
		args, err := mcpArguments(k.Mcp.GetArguments(), w, values)
		if err != nil {
			return nil, err
		}
		shown, _ := json.MarshalIndent(args, "", "  ")
		ask.Question = fmt.Sprintf("Call the tool %s of the MCP server %s with these arguments?", k.Mcp.GetTool(), k.Mcp.GetConnection())
		ask.Detail = string(shown) + "\n\nThe tool belongs to the server, not to Studio: what it changes there, Studio cannot undo."
		if table := k.Mcp.GetTable(); table != "" {
			ask.Detail += fmt.Sprintf(" The rows it answers are loaded into the table %s.", table)
		}
	case *studiov1.Step_Gate:
		ask.Question, ask.Sql = "Check whether there is anything for the rest of the run to do?", k.Gate.GetSql()
	case *studiov1.Step_Notify:
		ask.Question, ask.Detail = fmt.Sprintf("Send this message to %s?", k.Notify.GetConnection()), fill(k.Notify.GetMessage(), values)
	case *studiov1.Step_Profile:
		ask.Question = fmt.Sprintf("Measure every column of %s and write the measures to %s?", k.Profile.GetTable(), k.Profile.GetInto())
	case *studiov1.Step_Compare:
		ask.Question = fmt.Sprintf("Compare these two queries and write where they differ to %s?", k.Compare.GetInto())
		ask.Detail = fmt.Sprintf("%s:\n%s\n\n%s:\n%s", k.Compare.GetLeft().GetLabel(), strings.TrimSpace(k.Compare.GetLeft().GetSql()), k.Compare.GetRight().GetLabel(), strings.TrimSpace(k.Compare.GetRight().GetSql()))
	case *studiov1.Step_Copy:
		verb := "replacing the rows it has"
		if k.Copy.GetMode() == studiov1.ImportMode_IMPORT_MODE_APPEND {
			verb = "adding to the rows it has"
		}
		c, err := m.rt.Connection(id, k.Copy.GetConnection())
		if err != nil {
			return nil, err
		}
		ask.Question = fmt.Sprintf("Send these rows to the table %s in %s, %s?", k.Copy.GetTable(), c.Name, verb)
		ask.Sql = k.Copy.GetSql()
		ask.Detail = fmt.Sprintf("%s is a %s database (%s). This leaves the project and Studio cannot undo it.", c.Name, c.Kind, where(c))
		if c.Kind == "teradata" {
			ask.Detail = fmt.Sprintf("%s is %s. The table must already be there. The rows are sent in batches, not as one transaction, and Studio cannot undo it.", c.Name, where(c))
		}
	}
	var err error
	ask.Digest, err = digest.Of(map[string]any{"project": id, "run": number, "step": step.GetId(), "question": ask.GetQuestion(), "sql": ask.GetSql(), "detail": ask.GetDetail()})
	return ask, err
}

// do runs one step and says what it did in a sentence, with counts and never row values.
func (m *Manager) do(ctx context.Context, id string, w *studiov1.Workflow, step *studiov1.Step, sr *studiov1.StepRun, values map[string]string) (string, error) {
	p, err := m.rt.Project(id)
	if err != nil {
		return "", err
	}
	sr.DoneBy = "Studio"
	switch k := step.GetKind().(type) {
	case *studiov1.Step_Import:
		file, table := fill(k.Import.GetFile(), values), k.Import.GetTable()
		path, err := m.rt.Store.ImportPath(id, file)
		if err != nil {
			return "", err
		}
		return m.load(ctx, p, path, file, table, k.Import.GetMode())
	case *studiov1.Step_Fetch:
		c, err := m.rt.Connection(id, k.Fetch.GetConnection())
		if err != nil {
			return "", err
		}
		if c.Kind == "teradata" {
			if c.Problem != "" {
				return "", errors.New(c.Problem)
			}
			path, columns, err := m.rt.TeradataFetch(ctx, id, c.Name, k.Fetch.GetSql())
			if err != nil {
				return "", err
			}
			if path == "" {
				// No rows is an answer too (no exceptions today): the table is there, and empty when it is replaced.
				table := k.Fetch.GetTable()
				quoted := make([]string, len(columns))
				for i, col := range columns {
					quoted[i] = `"` + strings.ReplaceAll(col, `"`, `""`) + `" VARCHAR`
				}
				statements := fmt.Sprintf(`CREATE TABLE IF NOT EXISTS "%s" (%s)`, table, strings.Join(quoted, ", "))
				if k.Fetch.GetMode() != studiov1.ImportMode_IMPORT_MODE_APPEND {
					statements += fmt.Sprintf(`; DELETE FROM "%s"`, table)
				}
				if _, err := p.DB.Change(ctx, statements); err != nil {
					return "", err
				}
				summary := fmt.Sprintf("The query returned no rows from Teradata (%s); %s has none added.", c.Name, table)
				m.rt.DataChanged(p, summary)
				return summary, nil
			}
			defer os.Remove(path)
			return m.load(ctx, p, path, "Teradata ("+c.Name+")", k.Fetch.GetTable(), k.Fetch.GetMode())
		}
		if k.Fetch.GetSql() != "" {
			return "", fmt.Errorf("%s is an API, which takes a path, not a query", c.Name)
		}
		escaped := map[string]string{}
		for name, value := range values {
			escaped[name] = url.QueryEscape(value)
		}
		path, err := m.rt.Fetch(ctx, id, c, fill(k.Fetch.GetPath(), escaped), k.Fetch.GetRowsAt())
		if err != nil {
			return "", err
		}
		defer os.Remove(path)
		return m.load(ctx, p, path, "the API "+c.Name, k.Fetch.GetTable(), k.Fetch.GetMode())
	case *studiov1.Step_Sql:
		if name := k.Sql.GetConnection(); name != "" {
			return m.rt.TeradataRun(ctx, id, name, k.Sql.GetStatements())
		}
		summary, err := p.DB.Change(ctx, k.Sql.GetStatements())
		if err != nil {
			return "", err
		}
		m.rt.DataChanged(p, summary)
		return sentence(errors.New(summary)), nil
	case *studiov1.Step_Agent:
		agent := m.agent()
		if agent == nil {
			return "", errors.New("no agent is connected, so this step cannot run")
		}
		sr.DoneBy = "agent"
		res, err := agent.Do(studio.WithActor(ctx, "agent"), id, fill(k.Agent.GetInstructions(), values))
		sr.AgentSession = res.Session
		if res.By != "" {
			sr.DoneBy = res.By
		}
		if err != nil {
			return "", err
		}
		return clip(res.Text, 600), nil
	case *studiov1.Step_Service:
		return m.service(ctx, id, p, k.Service, values)
	case *studiov1.Step_Passages:
		return m.passages(ctx, id, p, k.Passages, values)
	case *studiov1.Step_Mcp:
		return m.mcp(ctx, id, p, w, k.Mcp, values)
	case *studiov1.Step_Gate:
		_, rows, _, err := p.DB.Select(ctx, strings.TrimRight(strings.TrimSpace(k.Gate.GetSql()), "; \n\t"), 1)
		if err != nil {
			return "", err
		}
		any := len(rows) > 0
		if any == (k.Gate.GetStopWhen() == studiov1.GateWhen_GATE_WHEN_ANY_ROWS) {
			because := strings.TrimSpace(k.Gate.GetBecause())
			if because == "" {
				because = "There is nothing for the rest of the run to do."
			}
			return "", &stopHere{because: because + " The run stopped here; the steps after this one were not needed."}
		}
		return "There is work to do; the run goes on.", nil
	case *studiov1.Step_Notify:
		// Filled once, with the run's parameters and the query's numbers together: a name not yet known must not be emptied first.
		filling := map[string]string{}
		for name, value := range values {
			filling[name] = value
		}
		if query := strings.TrimRight(strings.TrimSpace(k.Notify.GetSql()), "; \n\t"); query != "" {
			columns, rows, _, err := p.DB.Select(ctx, query, 1)
			if err != nil {
				return "", err
			}
			for i, col := range columns {
				text := "0"
				if len(rows) > 0 && rows[0][i] != nil {
					switch v := rows[0][i].(type) {
					case int, int8, int16, int32, int64, uint8, uint16, uint32, uint64:
						text = fmt.Sprint(v)
					case float32, float64:
						text = strings.TrimRight(strings.TrimRight(fmt.Sprintf("%.2f", v), "0"), ".")
					default:
						return "", fmt.Errorf("the column %s of the message's query is not a number. Only numbers can be put into a message, so that what a row says does not leave the project", col)
					}
				}
				filling[col] = text
			}
		}
		message := fill(k.Notify.GetMessage(), filling)
		if err := m.rt.Notify(ctx, id, k.Notify.GetConnection(), message); err != nil {
			return "", err
		}
		return fmt.Sprintf("Sent a message to %s.", k.Notify.GetConnection()), nil
	case *studiov1.Step_Profile:
		return m.rt.Profile(ctx, id, k.Profile.GetConnection(), k.Profile.GetTable(), k.Profile.GetInto())
	case *studiov1.Step_Compare:
		side := func(s *studiov1.CompareSide) studio.Side {
			return studio.Side{Connection: s.GetConnection(), SQL: s.GetSql(), Label: s.GetLabel()}
		}
		return m.rt.Compare(ctx, id, side(k.Compare.GetLeft()), side(k.Compare.GetRight()), k.Compare.GetKeys(), k.Compare.GetInto(), k.Compare.GetTolerance())
	case *studiov1.Step_Review:
		sr.DoneBy = sr.GetAnsweredBy()
		return "Looked at and approved.", nil
	case *studiov1.Step_Copy:
		c, err := m.rt.Connection(id, k.Copy.GetConnection())
		switch {
		case err != nil:
			return "", err
		case c.Problem != "":
			return "", errors.New(c.Problem)
		case !c.Write:
			return "", fmt.Errorf("the connection %s was made to read only. Connect it again so that it can be written to", c.Name)
		}
		query := strings.TrimRight(strings.TrimSpace(k.Copy.GetSql()), ";")
		_, counted, _, err := p.DB.Select(ctx, "SELECT count(*) FROM ("+query+")", 1)
		if err != nil {
			return "", err
		}
		rows, _ := counted[0][0].(int64)
		if c.Kind == "teradata" {
			columns, data, more, err := p.DB.Select(ctx, query, studio.MaxTeradataRows)
			if err != nil {
				return "", err
			}
			if more {
				return "", fmt.Errorf("the query has %d rows, more than can be sent to Teradata row by row (%d). Put the file where Teradata can read it and load it with a statement inside Teradata", rows, studio.MaxTeradataRows)
			}
			replace := k.Copy.GetMode() != studiov1.ImportMode_IMPORT_MODE_APPEND
			sent, err := m.rt.TeradataLoad(ctx, id, c.Name, k.Copy.GetTable(), columns, data, replace)
			if err != nil {
				return "", err
			}
			verb := "Replaced the rows of"
			if !replace {
				verb = "Added to"
			}
			return fmt.Sprintf("%s %s in Teradata (%s) with %d rows.", verb, k.Copy.GetTable(), c.Name, sent), nil
		}
		if strings.Contains(k.Copy.GetTable(), ".") {
			return "", fmt.Errorf("%q: only a Teradata table is named with its database", k.Copy.GetTable())
		}
		to := fmt.Sprintf(`"%s"."%s"`, c.Name, k.Copy.GetTable())
		statements := fmt.Sprintf("CREATE TABLE IF NOT EXISTS %s AS SELECT * FROM (%s) LIMIT 0;\n", to, query)
		if k.Copy.GetMode() != studiov1.ImportMode_IMPORT_MODE_APPEND {
			statements += "DELETE FROM " + to + ";\n"
		}
		statements += fmt.Sprintf("INSERT INTO %s SELECT * FROM (%s)", to, query)
		if _, err := p.DB.Change(ctx, statements); err != nil {
			return "", err
		}
		verb := "Replaced the rows of"
		if k.Copy.GetMode() == studiov1.ImportMode_IMPORT_MODE_APPEND {
			verb = "Added to"
		}
		return fmt.Sprintf("%s %s in %s with %d rows.", verb, k.Copy.GetTable(), c.Name, rows), nil
	}
	return "", errors.New("this kind of step cannot be run")
}

// load puts a file's rows into a table, replacing the rows it has or adding
// to them, and keeps the table itself, so what is built on it stays.
func (m *Manager) load(ctx context.Context, p *studio.Open, path, from, table string, mode studiov1.ImportMode) (string, error) {
	incoming := table + "__incoming"
	if _, err := p.DB.Change(ctx, fmt.Sprintf(`DROP TABLE IF EXISTS "%s"`, incoming)); err != nil {
		return "", err
	}
	rows, err := p.DB.ImportFile(ctx, path, incoming)
	if err != nil {
		return "", err
	}
	target, missing := p.DB.Describe(ctx, table)
	// When every incoming column is one the table has, rows go in by column name: a JSON answer or a file
	// whose columns are in another order still lands in the right ones. Otherwise by position, as written.
	by := ""
	if arrived, err := p.DB.Describe(ctx, incoming); missing == nil && err == nil && len(arrived.Columns) > 0 {
		has := map[string]bool{}
		for _, c := range target.Columns {
			has[strings.ToLower(c.Name)] = true
		}
		by = " BY NAME"
		for _, c := range arrived.Columns {
			if !has[strings.ToLower(c.Name)] {
				by = ""
				break
			}
		}
	}
	var move, summary string
	switch {
	case missing != nil:
		move = fmt.Sprintf(`ALTER TABLE "%s" RENAME TO "%s"`, incoming, table)
		summary = fmt.Sprintf("Made the table %s with %d rows from %s.", table, rows, from)
	case mode == studiov1.ImportMode_IMPORT_MODE_APPEND:
		move = fmt.Sprintf(`INSERT INTO "%s"%s SELECT * FROM "%s"; DROP TABLE "%s"`, table, by, incoming, incoming)
		summary = fmt.Sprintf("Added %d rows from %s to %s.", rows, from, table)
	default:
		move = fmt.Sprintf(`DELETE FROM "%s"; INSERT INTO "%s"%s SELECT * FROM "%s"; DROP TABLE "%s"`, table, table, by, incoming, incoming)
		summary = fmt.Sprintf("Replaced the rows of %s with %d rows from %s.", table, rows, from)
	}
	if _, err := p.DB.Change(ctx, move); err != nil {
		_, _ = p.DB.Change(ctx, fmt.Sprintf(`DROP TABLE IF EXISTS "%s"`, incoming))
		return "", err
	}
	m.rt.DataChanged(p, summary)
	return summary, nil
}

// mcpArguments reads a step's arguments and puts a run's values into its strings. The values go in after the
// JSON is read, so a value cannot add a field or change the shape of what is sent. A string that is nothing
// but {{name}} of a number parameter is sent as that number, since a tool that takes a number refuses text;
// when the run gave it no value, the field is left out.
func mcpArguments(text string, w *studiov1.Workflow, values map[string]string) (map[string]any, error) {
	args := map[string]any{}
	if strings.TrimSpace(text) != "" {
		if err := json.Unmarshal([]byte(text), &args); err != nil {
			return nil, errors.New("the step's arguments are not a JSON object")
		}
	}
	numbers := map[string]bool{}
	for _, p := range w.GetParameters() {
		numbers[p.GetName()] = p.GetKind() == studiov1.ParameterKind_PARAMETER_KIND_NUMBER
	}
	type absent struct{}
	var walk func(v any) any
	walk = func(v any) any {
		switch x := v.(type) {
		case string:
			if ref := reference.FindStringSubmatch(x); ref != nil && ref[0] == strings.TrimSpace(x) && numbers[ref[1]] {
				value := strings.TrimSpace(values[ref[1]])
				if value == "" {
					return absent{}
				}
				if whole, err := strconv.ParseInt(value, 10, 64); err == nil {
					return whole
				}
				if number, err := strconv.ParseFloat(value, 64); err == nil {
					return number
				}
			}
			return fill(x, values)
		case []any:
			for i := range x {
				if x[i] = walk(x[i]); x[i] == (absent{}) {
					x[i] = nil
				}
			}
		case map[string]any:
			for k := range x {
				if x[k] = walk(x[k]); x[k] == (absent{}) {
					delete(x, k)
				}
			}
		}
		return v
	}
	walk(args)
	return args, nil
}

// mcp calls a tool of a connected server and loads the rows it answers, when the step names a table.
func (m *Manager) mcp(ctx context.Context, id string, p *studio.Open, w *studiov1.Workflow, step *studiov1.McpStep, values map[string]string) (string, error) {
	args, err := mcpArguments(step.GetArguments(), w, values)
	if err != nil {
		return "", err
	}
	answer, err := m.rt.MCPCall(ctx, id, step.GetConnection(), step.GetTool(), args, false)
	if err != nil {
		return "", err
	}
	did := fmt.Sprintf("Called the tool %s of %s.", step.GetTool(), step.GetConnection())
	table := step.GetTable()
	if table == "" {
		return did, nil
	}
	rows, err := answer.Rows(step.GetRowsAt())
	if err != nil {
		return "", err
	}
	if len(rows) == 0 {
		if _, missing := p.DB.Describe(ctx, table); missing == nil && step.GetMode() != studiov1.ImportMode_IMPORT_MODE_APPEND {
			if _, err := p.DB.Change(ctx, fmt.Sprintf(`DELETE FROM "%s"`, table)); err != nil {
				return "", err
			}
			m.rt.DataChanged(p, did)
			return did + fmt.Sprintf(" It answered no rows; %s has none now.", table), nil
		}
		return did + fmt.Sprintf(" It answered no rows; %s has none added.", table), nil
	}
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return "", err
	}
	file, err := os.CreateTemp(dir, ".fetched-*.json")
	if err != nil {
		return "", err
	}
	defer os.Remove(file.Name())
	err = json.NewEncoder(file).Encode(rows)
	if closed := file.Close(); err == nil {
		err = closed
	}
	if err != nil {
		return "", err
	}
	return m.load(ctx, p, file.Name(), "the tool "+step.GetTool()+" of "+step.GetConnection(), table, step.GetMode())
}

// MaxPassages is the most passages one step loads.
const MaxPassages = 200_000

// passages reads documents in the imports folder and loads their text, cut into passages.
func (m *Manager) passages(ctx context.Context, id string, p *studio.Open, step *studiov1.PassagesStep, values map[string]string) (string, error) {
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return "", err
	}
	table, pattern := step.GetTable(), fill(step.GetFiles(), values)
	if pattern != "" {
		if _, err := filepath.Match(pattern, "x"); err != nil || pattern != filepath.Base(pattern) {
			return "", fmt.Errorf("%q is not a pattern on a file name, such as *.pdf", pattern)
		}
	}
	appending := step.GetMode() == studiov1.ImportMode_IMPORT_MODE_APPEND
	have := map[string]bool{}
	if _, missing := p.DB.Describe(ctx, table); missing == nil && appending {
		_, rows, more, err := p.DB.Select(ctx, fmt.Sprintf(`SELECT DISTINCT source_file FROM "%s"`, table), MaxPassages)
		if err != nil {
			return "", fmt.Errorf("the table %s has no column source_file, so it is not a table of passages", table)
		}
		if more {
			return "", fmt.Errorf("the table %s holds more documents than can be told apart from new ones", table)
		}
		for _, row := range rows {
			if name, ok := row[0].(string); ok {
				have[name] = true
			}
		}
	}
	entries, _ := os.ReadDir(filepath.Join(dir, project.ImportsDir))
	var out []map[string]any
	read, already := 0, 0
	var scans, unread []string
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || strings.HasPrefix(name, ".") {
			continue
		}
		if pattern != "" {
			if ok, _ := filepath.Match(pattern, name); !ok {
				continue
			}
		} else if !documents.Readable(name) {
			continue
		}
		if have[name] {
			already++
			continue
		}
		if err := ctx.Err(); err != nil {
			return "", err
		}
		pages, err := documents.Pages(filepath.Join(dir, project.ImportsDir, name))
		switch {
		case errors.Is(err, documents.ErrNoText):
			scans = append(scans, name)
			continue
		case err != nil:
			unread = append(unread, name)
			continue
		}
		read++
		for _, passage := range documents.Cut(pages, int(step.GetChars()), overlapOf(step)) {
			out = append(out, map[string]any{"passage_id": fmt.Sprintf("%s#%d", name, passage.Number), "source_file": name, "page": passage.Page,
				"passage": passage.Number, "text": passage.Text, "chars": utf8.RuneCountInString(passage.Text)})
		}
		if len(out) > MaxPassages {
			return "", fmt.Errorf("the documents make more than %d passages; read fewer at a time with a pattern", MaxPassages)
		}
	}
	// What could not be read is said by name: the name of a file is not what it holds.
	var notes []string
	if already > 0 {
		notes = append(notes, fmt.Sprintf("Read before and left as they are: %d.", already))
	}
	if len(scans) > 0 {
		notes = append(notes, fmt.Sprintf("Without text in them, probably scans, which cannot be read yet: %d (%s).", len(scans), some(scans)))
	}
	if len(unread) > 0 {
		notes = append(notes, fmt.Sprintf("Could not be read (damaged, protected or not a kind that is read): %d (%s).", len(unread), some(unread)))
	}
	if read == 0 {
		if len(scans)+len(unread) > 0 && already == 0 {
			return "", errors.New(strings.TrimSpace("No document could be read. " + strings.Join(notes, " ")))
		}
		return strings.TrimSpace("There were no new documents to read. " + strings.Join(notes, " ")), nil
	}
	file, err := os.CreateTemp(dir, ".fetched-*.json")
	if err != nil {
		return "", err
	}
	defer os.Remove(file.Name())
	err = json.NewEncoder(file).Encode(out)
	if closed := file.Close(); err == nil {
		err = closed
	}
	if err != nil {
		return "", err
	}
	summary, err := m.load(ctx, p, file.Name(), counted(read, "document"), table, step.GetMode())
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(summary + " " + strings.Join(notes, " ")), nil
}

func overlapOf(step *studiov1.PassagesStep) int {
	if step.GetOverlap() == 0 {
		return -1
	}
	return int(step.GetOverlap())
}

// counted is a number with its noun, in the singular for one.
func counted(n int, noun string) string {
	if n == 1 {
		return "1 " + noun
	}
	return fmt.Sprintf("%d %ss", n, noun)
}

// some names the first few of a list.
func some(names []string) string {
	if len(names) > 5 {
		return strings.Join(names[:5], ", ") + fmt.Sprintf(" and %d more", len(names)-5)
	}
	return strings.Join(names, ", ")
}

// plain makes a value of the database one that JSON carries.
func plain(v any) any {
	switch x := v.(type) {
	case nil, bool, string, int, int8, int16, int32, int64, uint, uint8, uint16, uint32, uint64, float32, float64:
		return x
	case time.Time:
		return x.UTC().Format(time.RFC3339Nano)
	case []byte:
		return string(x)
	case interface{ Float64() float64 }:
		return x.Float64()
	case fmt.Stringer:
		return x.String()
	}
	if _, err := json.Marshal(v); err != nil {
		return fmt.Sprint(v)
	}
	return v
}

// service hands a query's rows to one of the project's services and loads what it answers.
func (m *Manager) service(ctx context.Context, id string, p *studio.Open, step *studiov1.ServiceStep, values map[string]string) (string, error) {
	if m.services == nil {
		return "", errors.New("this Studio runs no services")
	}
	name := step.GetService()
	sent := []map[string]any{}
	if query := strings.TrimRight(strings.TrimSpace(step.GetSql()), "; \n\t"); query != "" {
		columns, rows, more, err := p.DB.Select(ctx, query, MaxServiceRows)
		if err != nil {
			return "", err
		}
		if more {
			return "", fmt.Errorf("the query has more rows than a service is handed at once (%d). Narrow it, or have the service read the data where it is", MaxServiceRows)
		}
		for _, row := range rows {
			one := make(map[string]any, len(columns))
			for i, column := range columns {
				one[column] = plain(row[i])
			}
			sent = append(sent, one)
		}
	}
	raw, err := m.services.Call(ctx, id, name, step.GetPath(), map[string]any{"parameters": values, "rows": sent})
	if err != nil {
		return "", err
	}
	var answer struct {
		Rows []map[string]any `json:"rows"`
	}
	if err := json.Unmarshal(raw, &answer); err != nil {
		return "", fmt.Errorf("the service %s did not answer JSON of the shape {\"rows\": [...]}", name)
	}
	did := fmt.Sprintf("Sent %d rows to the service %s; it answered %d.", len(sent), name, len(answer.Rows))
	table := step.GetTable()
	if table == "" {
		return did, nil
	}
	if len(answer.Rows) > MaxServiceRows {
		return "", fmt.Errorf("the service %s answered more rows than are taken at once (%d)", name, MaxServiceRows)
	}
	if len(answer.Rows) == 0 {
		// No rows is an answer too. A table that is there is emptied when it is replaced; one that is not cannot be made from nothing.
		if _, missing := p.DB.Describe(ctx, table); missing == nil && step.GetMode() != studiov1.ImportMode_IMPORT_MODE_APPEND {
			if _, err := p.DB.Change(ctx, fmt.Sprintf(`DELETE FROM "%s"`, table)); err != nil {
				return "", err
			}
			m.rt.DataChanged(p, did)
			return did + fmt.Sprintf(" %s has no rows now.", table), nil
		}
		return did + fmt.Sprintf(" %s has none added.", table), nil
	}
	dir, err := m.rt.Store.Dir(id)
	if err != nil {
		return "", err
	}
	file, err := os.CreateTemp(dir, ".fetched-*.json")
	if err != nil {
		return "", err
	}
	defer os.Remove(file.Name())
	err = json.NewEncoder(file).Encode(answer.Rows)
	if closed := file.Close(); err == nil {
		err = closed
	}
	if err != nil {
		return "", err
	}
	return m.load(ctx, p, file.Name(), "the service "+name, table, step.GetMode())
}

func where(c *studio.Connection) string {
	if c.Kind == "api" {
		return "at " + c.URL
	}
	if c.Kind == "teradata" {
		who := "signed in with a token"
		if c.User != "" {
			who = "signed in as " + c.User
		}
		return fmt.Sprintf("the Teradata system %s at %s, %s", c.System, c.URL, who)
	}
	if c.Secret != "" {
		return "reached with the connection in " + c.Secret
	}
	return "the file " + c.File
}

// sentence makes an error's text a sentence a person can read.
func sentence(err error) string {
	text := strings.TrimSpace(err.Error())
	if text == "" {
		return ""
	}
	text = strings.ToUpper(text[:1]) + text[1:]
	if !strings.ContainsAny(text[len(text)-1:], ".!?") {
		text += "."
	}
	return text
}

func clip(text string, max int) string {
	text = strings.TrimSpace(text)
	if r := []rune(text); len(r) > max {
		return string(r[:max]) + "…"
	}
	return text
}
