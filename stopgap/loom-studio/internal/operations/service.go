package operations

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/types/known/structpb"

	surfacesv1 "github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1"
	"github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1/surfacesv1connect"
	"github.com/teradata-labs/loom-studio/internal/digest"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// RunsFile is the record of what ran: one JSON object a line, oldest first. It never holds an argument's value.
const RunsFile = "operation-runs.jsonl"

// Source is the id pages read the project's database by; views of it read again after an operation.
const Source = "app"

// remembered is how many answers are kept per project, so a press sent twice runs once.
const remembered = 200

type projectKey struct{}

// WithProject says which project a call is for; the server sets it from the path.
func WithProject(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, projectKey{}, id)
}

// Service is Surfaces UI's OperationService over a project's operations.
type Service struct {
	surfacesv1connect.UnimplementedOperationServiceHandler
	rt *studio.Runtime
	// person is who is at the app when nobody signed in.
	person func() string
	now    func() time.Time

	mu       sync.Mutex
	answered map[string]map[string]*surfacesv1.RunOperationResponse
	order    map[string][]string
}

// New makes the service. person names whoever is at the app when the process asks nobody to sign in.
func New(rt *studio.Runtime, person func() string) *Service {
	return &Service{rt: rt, person: person, now: time.Now, answered: map[string]map[string]*surfacesv1.RunOperationResponse{}, order: map[string][]string{}}
}

// SetClock replaces the clock, for tests.
func (s *Service) SetClock(now func() time.Time) { s.now = now }

func (s *Service) actor(ctx context.Context) string {
	if name := studio.Person(ctx); name != "" {
		return name
	}
	return s.person()
}

func (s *Service) project(ctx context.Context) (id, dir string, err error) {
	id, _ = ctx.Value(projectKey{}).(string)
	dir, err = s.rt.Store.Dir(id)
	if err != nil {
		return "", "", connect.NewError(connect.CodeNotFound, err)
	}
	return id, dir, nil
}

var fieldType = map[string]surfacesv1.FieldType{
	"text": surfacesv1.FieldType_FIELD_TYPE_TEXT, "number": surfacesv1.FieldType_FIELD_TYPE_NUMBER, "integer": surfacesv1.FieldType_FIELD_TYPE_INTEGER,
	"boolean": surfacesv1.FieldType_FIELD_TYPE_BOOLEAN, "date": surfacesv1.FieldType_FIELD_TYPE_DATE, "datetime": surfacesv1.FieldType_FIELD_TYPE_DATETIME,
	"choice": surfacesv1.FieldType_FIELD_TYPE_CHOICE,
}

var effects = map[string]surfacesv1.OperationEffect{
	"create": surfacesv1.OperationEffect_OPERATION_EFFECT_CREATE, "update": surfacesv1.OperationEffect_OPERATION_EFFECT_UPDATE, "delete": surfacesv1.OperationEffect_OPERATION_EFFECT_DELETE,
}

var risks = map[string]surfacesv1.ApprovalRisk{
	"low": surfacesv1.ApprovalRisk_APPROVAL_RISK_LOW, "high": surfacesv1.ApprovalRisk_APPROVAL_RISK_HIGH, "irreversible": surfacesv1.ApprovalRisk_APPROVAL_RISK_IRREVERSIBLE,
}

// Proto is a definition as a page is told about it: never its statements.
func Proto(d Definition) *surfacesv1.OperationDefinition {
	out := &surfacesv1.OperationDefinition{Id: d.ID, Title: d.Title, Description: d.Description, Effect: effects[d.Effect], Target: d.Table,
		Risk: risks[d.risk()], ReasonRequired: d.ReasonRequired, Refreshes: []string{Source}}
	for _, f := range d.Args {
		field := &surfacesv1.FormField{Name: f.Name, Label: f.Label, Type: fieldType[f.Type], Required: f.Required, Options: f.Options, Min: f.Min, Max: f.Max, MaxLength: f.MaxLength, Pattern: f.Pattern, Help: f.Help}
		out.Args = append(out.Args, field)
	}
	return out
}

func (s *Service) ListOperations(ctx context.Context, _ *connect.Request[surfacesv1.ListOperationsRequest]) (*connect.Response[surfacesv1.ListOperationsResponse], error) {
	_, dir, err := s.project(ctx)
	if err != nil {
		return nil, err
	}
	list, err := Read(dir)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	out := &surfacesv1.ListOperationsResponse{}
	for _, d := range list {
		out.Operations = append(out.Operations, Proto(d))
	}
	return connect.NewResponse(out), nil
}

func find(dir, id string) (*Definition, error) {
	list, err := Read(dir)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	for i := range list {
		if list[i].ID == id {
			return &list[i], nil
		}
	}
	return nil, connect.NewError(connect.CodeNotFound, fmt.Errorf("this project has no operation %q", id))
}

func (s *Service) GetOperation(ctx context.Context, req *connect.Request[surfacesv1.GetOperationRequest]) (*connect.Response[surfacesv1.GetOperationResponse], error) {
	_, dir, err := s.project(ctx)
	if err != nil {
		return nil, err
	}
	d, err := find(dir, req.Msg.GetId())
	if err != nil {
		return nil, err
	}
	return connect.NewResponse(&surfacesv1.GetOperationResponse{Operation: Proto(*d)}), nil
}

// Check holds given values against an operation's arguments. values are what the statements will be given:
// a number as a number, a date as ISO text, nothing as nil. With any error nothing may run.
func Check(d Definition, given map[string]any) (values map[string]any, problems []*surfacesv1.FieldError) {
	values = map[string]any{}
	bad := func(field, message string) {
		problems = append(problems, &surfacesv1.FieldError{Field: field, Message: message})
	}
	known := map[string]bool{}
	for _, f := range d.Args {
		known[f.Name] = true
		raw, present := given[f.Name]
		if text, ok := raw.(string); ok && strings.TrimSpace(text) == "" {
			present = false
		}
		if !present || raw == nil {
			values[f.Name] = nil
			if f.Required {
				bad(f.Name, "This is needed.")
			}
			continue
		}
		switch f.Type {
		case "text", "choice":
			text, ok := raw.(string)
			if !ok {
				bad(f.Name, "This must be text.")
				continue
			}
			if f.Type == "choice" {
				found := false
				for _, o := range f.Options {
					found = found || o == text
				}
				if !found {
					bad(f.Name, "This must be one of: "+strings.Join(f.Options, ", ")+".")
					continue
				}
			}
			if f.MaxLength != nil && utf8.RuneCountInString(text) > int(*f.MaxLength) {
				bad(f.Name, fmt.Sprintf("This can be %d characters at most.", *f.MaxLength))
				continue
			}
			if f.Pattern != "" {
				if re, err := regexp.Compile(f.Pattern); err != nil || !re.MatchString(text) {
					bad(f.Name, "This is not in the form that is asked for.")
					continue
				}
			}
			values[f.Name] = text
		case "number", "integer":
			var n float64
			switch v := raw.(type) {
			case float64:
				n = v
			case string:
				parsed, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
				if err != nil {
					bad(f.Name, "This must be a number.")
					continue
				}
				n = parsed
			default:
				bad(f.Name, "This must be a number.")
				continue
			}
			if math.IsNaN(n) || math.IsInf(n, 0) {
				bad(f.Name, "This must be a number.")
				continue
			}
			if f.Type == "integer" && (n != math.Trunc(n) || math.Abs(n) > 1<<53) {
				bad(f.Name, "This must be a whole number.")
				continue
			}
			if f.Min != nil && n < *f.Min {
				bad(f.Name, "This must be "+strconv.FormatFloat(*f.Min, 'f', -1, 64)+" or more.")
				continue
			}
			if f.Max != nil && n > *f.Max {
				bad(f.Name, "This must be "+strconv.FormatFloat(*f.Max, 'f', -1, 64)+" or less.")
				continue
			}
			if f.Type == "integer" {
				values[f.Name] = int64(n)
			} else {
				values[f.Name] = n
			}
		case "boolean":
			switch v := raw.(type) {
			case bool:
				values[f.Name] = v
			case string:
				if v != "true" && v != "false" {
					bad(f.Name, "This must be yes or no.")
					continue
				}
				values[f.Name] = v == "true"
			default:
				bad(f.Name, "This must be yes or no.")
			}
		case "date":
			text, _ := raw.(string)
			if _, err := time.Parse("2006-01-02", text); err != nil {
				bad(f.Name, "This must be a date, as 2026-01-31.")
				continue
			}
			values[f.Name] = text
		case "datetime":
			text, _ := raw.(string)
			at, err := time.Parse(time.RFC3339, text)
			if err != nil {
				bad(f.Name, "This must be a date and time.")
				continue
			}
			values[f.Name] = at.UTC().Format("2006-01-02T15:04:05.000Z")
		}
	}
	for name := range given {
		if !known[name] {
			bad(name, "This operation takes no such value.")
		}
	}
	return values, problems
}

// statements are an operation's statements with their values in place. extra are the values Studio fills in.
func statements(d Definition, values, extra map[string]any) ([]studio.Statement, bool, error) {
	var out []studio.Statement
	newID := false
	for _, text := range d.Statements {
		b, err := bind(text)
		if err != nil {
			return nil, false, err
		}
		st := studio.Statement{SQL: b.sql}
		for _, name := range b.names {
			if v, ok := extra[name]; ok {
				st.Args = append(st.Args, v)
				newID = newID || name == ValueNewID
				continue
			}
			st.Args = append(st.Args, values[name])
		}
		out = append(out, st)
	}
	return out, newID, nil
}

// Try runs a set of operations against a database with empty values and takes the changes back, to find a
// table or column that is not there or SQL that cannot be read before a person meets it.
func Try(ctx context.Context, db studio.Database, list []Definition) []string {
	var problems []string
	for _, d := range list {
		sts, _, err := statements(d, map[string]any{}, map[string]any{ValueActor: nil, ValueNow: nil, ValueNewID: nil})
		if err != nil {
			problems = append(problems, "operation "+d.ID+": "+err.Error())
			continue
		}
		if err := db.Try(ctx, sts); err != nil {
			problems = append(problems, "operation "+d.ID+": "+err.Error())
		}
	}
	return problems
}

func newID() (string, error) {
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	// A version 4 UUID.
	raw[6] = raw[6]&0x0f | 0x40
	raw[8] = raw[8]&0x3f | 0x80
	h := hex.EncodeToString(raw)
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:], nil
}

func (s *Service) RunOperation(ctx context.Context, req *connect.Request[surfacesv1.RunOperationRequest]) (*connect.Response[surfacesv1.RunOperationResponse], error) {
	id, dir, err := s.project(ctx)
	if err != nil {
		return nil, err
	}
	d, err := find(dir, req.Msg.GetOperationId())
	if err != nil {
		return nil, err
	}
	// A press sent twice is answered with the first answer. An answer that only asked for approval is not kept:
	// the same press comes back with the person's answer.
	key := req.Msg.GetIdempotencyKey()
	if key != "" {
		s.mu.Lock()
		kept := s.answered[id][key]
		s.mu.Unlock()
		if kept != nil {
			return connect.NewResponse(kept), nil
		}
	}
	res, err := s.run(ctx, id, dir, *d, req.Msg)
	if err != nil {
		return nil, err
	}
	if key != "" && res.GetStatus() != surfacesv1.OperationStatus_OPERATION_STATUS_NEEDS_APPROVAL {
		s.mu.Lock()
		if s.answered[id] == nil {
			s.answered[id] = map[string]*surfacesv1.RunOperationResponse{}
		}
		s.answered[id][key] = res
		s.order[id] = append(s.order[id], key)
		if len(s.order[id]) > remembered {
			delete(s.answered[id], s.order[id][0])
			s.order[id] = s.order[id][1:]
		}
		s.mu.Unlock()
	}
	return connect.NewResponse(res), nil
}

func (s *Service) run(ctx context.Context, id, dir string, d Definition, req *surfacesv1.RunOperationRequest) (*surfacesv1.RunOperationResponse, error) {
	started := s.now()
	who := s.actor(ctx)
	ctx = studio.WithActor(ctx, who)
	runID, err := newID()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	line := &surfacesv1.OperationRun{Id: runID, OperationId: d.ID, Actor: &surfacesv1.Actor{Id: who, Name: who}, StartedAt: started.UTC().Format(time.RFC3339),
		SurfaceId: req.GetSurfaceId(), Route: req.GetRoute()}
	end := func(res *surfacesv1.RunOperationResponse, action, summary string) (*surfacesv1.RunOperationResponse, error) {
		res.RunId = runID
		line.Status, line.Affected = res.GetStatus(), res.GetAffected()
		line.DurationMs = uint64(s.now().Sub(started).Milliseconds())
		if err := appendRun(dir, line); err != nil {
			return nil, connect.NewError(connect.CodeInternal, fmt.Errorf("the run could not be recorded: %w", err))
		}
		if action != "" {
			s.rt.Audit(ctx, id, action, "operation "+d.ID, summary, line.GetDigest())
		}
		return res, nil
	}

	if req.GetMatching() != nil || req.GetMatchingSourceId() != "" {
		return end(&surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_REFUSED, Message: "This operation changes one record at a time."}, "", "")
	}
	values, problems := Check(d, req.GetArgs().AsMap())
	if len(problems) > 0 {
		return end(&surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_INVALID, Errors: problems, Message: "Some values need another look."}, "", "")
	}

	// What a person is shown and what the digest stands for: the operation and the values as they were checked.
	shown := map[string]any{}
	for name, v := range values {
		if n, ok := v.(int64); ok {
			v = float64(n)
		}
		shown[name] = v
	}
	subject, err := structpb.NewStruct(map[string]any{"operation": d.ID, "args": shown})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	sum, err := digest.Of(map[string]any{"sql": "", "subject": subject.AsMap()})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	line.Digest = sum

	if d.NeedsApproval() {
		ask := &surfacesv1.ApprovalRequest{Id: "operation-" + strings.TrimPrefix(sum, "sha256:")[:16], Kind: surfacesv1.ApprovalKind_APPROVAL_KIND_PERMISSION,
			Title: d.Title + "?", Detail: strings.TrimSpace(d.Description + " It changes " + d.Table + "."), Subject: subject, Digest: sum, Risk: risks[d.risk()], ReasonRequired: d.ReasonRequired}
		answer := req.GetApproval()
		switch {
		case answer == nil:
			// Nothing is recorded for a question: the run is the answer to it.
			return &surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_NEEDS_APPROVAL, Approval: ask, Message: "A person must approve this first."}, nil
		case !answer.GetAllow():
			line.ApprovalId, line.Reason = ask.GetId(), oneLine(answer.GetReason())
			return end(&surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_REFUSED, Message: "Not approved. Nothing was changed."}, "operation.refused", "Not approved by the person at the app")
		case answer.GetDigest() != sum:
			// What was approved is not what was sent now: ask again, for what is in front of us.
			return &surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_NEEDS_APPROVAL, Approval: ask, Message: "The values changed since this was approved. Look again."}, nil
		case d.ReasonRequired && strings.TrimSpace(answer.GetReason()) == "":
			return &surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_NEEDS_APPROVAL, Approval: ask, Message: "Say why before approving."}, nil
		}
		line.ApprovalId, line.Reason = ask.GetId(), oneLine(answer.GetReason())
	}

	made, err := newID()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	sts, usesNewID, err := statements(d, values, map[string]any{ValueActor: who, ValueNow: started.UTC().Format("2006-01-02T15:04:05.000Z"), ValueNewID: made})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	p, err := s.rt.Project(id)
	if err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, err)
	}
	affected, err := p.DB.Exec(ctx, sts)
	if err != nil {
		if ctx.Err() != nil {
			return nil, connect.NewError(connect.CodeCanceled, ctx.Err())
		}
		// The database's own words may hold a value, so they are not passed on or recorded.
		return end(&surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_FAILED,
			Message: "The database refused the change, so nothing was changed. A value may break a rule of the table, such as one that must be unique."}, "operation.failed", "The database refused the change")
	}
	if d.Effect != "create" && affected == 0 {
		return end(&surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_STALE, Message: "The record has changed or is gone. Read it again and repeat the change."}, "operation.stale", "No row matched, so nothing was changed")
	}
	res := &surfacesv1.RunOperationResponse{Status: surfacesv1.OperationStatus_OPERATION_STATUS_DONE, Affected: uint64(affected), Message: "Done."}
	if usesNewID {
		res.Result, _ = structpb.NewStruct(map[string]any{"id": made})
	}
	return end(res, "operation.ran", fmt.Sprintf("%s: %s in %s", d.Title, plural(affected), d.Table))
}

func plural(n int64) string {
	if n == 1 {
		return "1 row changed"
	}
	return strconv.FormatInt(n, 10) + " rows changed"
}

func oneLine(text string) string {
	text = strings.Join(strings.Fields(text), " ")
	if len(text) > 500 {
		text = text[:500]
	}
	return text
}

var runsMu sync.Mutex

func appendRun(dir string, line *surfacesv1.OperationRun) error {
	raw, err := protojson.Marshal(line)
	if err != nil {
		return err
	}
	// protojson's spacing is not stable; one compact line a run.
	var compact json.RawMessage = raw
	raw, err = json.Marshal(compact)
	if err != nil {
		return err
	}
	runsMu.Lock()
	defer runsMu.Unlock()
	f, err := os.OpenFile(filepath.Join(dir, RunsFile), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	if _, err := f.Write(append(raw, '\n')); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

func (s *Service) ListOperationRuns(ctx context.Context, req *connect.Request[surfacesv1.ListOperationRunsRequest]) (*connect.Response[surfacesv1.ListOperationRunsResponse], error) {
	_, dir, err := s.project(ctx)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(filepath.Join(dir, RunsFile))
	if errors.Is(err, fs.ErrNotExist) {
		return connect.NewResponse(&surfacesv1.ListOperationRunsResponse{}), nil
	}
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer f.Close()
	var all []*surfacesv1.OperationRun
	scan := bufio.NewScanner(f)
	scan.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scan.Scan() {
		var run surfacesv1.OperationRun
		if protojson.Unmarshal(scan.Bytes(), &run) != nil {
			continue
		}
		if want := req.Msg.GetOperationId(); want == "" || want == run.GetOperationId() {
			all = append(all, &run)
		}
	}
	if err := scan.Err(); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	// Newest first; the token is how many were already given.
	skip, _ := strconv.Atoi(req.Msg.GetPageToken())
	size := int(req.Msg.GetPageSize())
	if size <= 0 || size > 200 {
		size = 50
	}
	out := &surfacesv1.ListOperationRunsResponse{}
	for i := len(all) - 1 - skip; i >= 0 && len(out.Runs) < size; i-- {
		out.Runs = append(out.Runs, all[i])
	}
	if skip+len(out.Runs) < len(all) {
		out.NextPageToken = strconv.Itoa(skip + len(out.Runs))
	}
	return connect.NewResponse(out), nil
}

// Mount is the service at its Connect path.
func (s *Service) Mount() studio.Mount {
	path, handler := surfacesv1connect.NewOperationServiceHandler(s)
	return studio.Mount{Path: path, Handler: handler}
}
