// Package api serves StudioService: what the window asks of its own process.
package api

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"connectrpc.com/connect"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/gen/studio/v1/studiov1connect"
	"github.com/teradata-labs/loom-studio/internal/handover"
	"github.com/teradata-labs/loom-studio/internal/plugins"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/services"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// Setup is what this process tells the window about itself.
type Setup struct {
	LoomURL     string
	LoomAgentID string
	LoomProblem string
	RunOnly     bool
	Version     string
	// SignIn is true when the process asks people to sign in; the window then reaches Loom through it.
	SignIn bool
}

// Export writes a project as a folder that runs on its own.
type Export func(ctx context.Context, id string, how ExportOptions) (*handover.Result, error)

// ExportOptions are what the person chose when handing a project over.
type ExportOptions struct {
	Directory    string
	WithoutAgent bool
	// Single asks for one program with the project inside it.
	Single bool
	// Target is the kind of machine, as os/arch; empty is this machine's.
	Target string
}

// LoomPath is where a process that asks for a sign-in passes calls on to Loom; the server serves it.
const LoomPath = "/loom"

var errRunOnly = errors.New("this process only runs finished apps; open the project in Studio to change it")

// Service implements StudioService over a runtime.
type Service struct {
	studiov1connect.UnimplementedStudioServiceHandler
	rt     *studio.Runtime
	setup  func() Setup
	export Export
	// services runs the project's own programs; nil when the process has none.
	services *services.Supervisor
	plugins  *plugins.Manager
}

// SetExport gives the service what writes a project out. Without it, and in
// a process that serves one project or asks for a sign-in, ExportProject refuses.
func (s *Service) SetExport(export Export) { s.export = export }

func (s *Service) ExportProject(ctx context.Context, req *connect.Request[studiov1.ExportProjectRequest]) (*connect.Response[studiov1.ExportProjectResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	// The folder is written on the machine Studio runs on, wherever the person says: only the person at that machine may.
	if s.export == nil || s.setup().SignIn || s.rt.Store.Single() != "" {
		return nil, connect.NewError(connect.CodePermissionDenied, errors.New("a project is handed over from the Studio it was built in, on the machine it runs on"))
	}
	res, err := s.export(studio.WithActor(ctx, Person()), req.Msg.GetProjectId(), ExportOptions{Directory: req.Msg.GetDirectory(), WithoutAgent: req.Msg.GetWithoutAgent(), Single: req.Msg.GetSingle(), Target: req.Msg.GetTarget()})
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.ExportProjectResponse{Directory: res.Directory, Files: res.Files, Notes: res.Notes}), nil
}

// New makes the service. setup is asked on every GetSetup, since Loom may come and go.
func New(rt *studio.Runtime, setup func() Setup) *Service {
	return &Service{rt: rt, setup: setup}
}

// fail maps an error to the Connect code a client can act on.
func fail(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, project.ErrNotFound) {
		return connect.NewError(connect.CodeNotFound, err)
	}
	if errors.Is(err, context.Canceled) {
		return connect.NewError(connect.CodeCanceled, err)
	}
	return connect.NewError(connect.CodeInvalidArgument, err)
}

func toProject(m *project.Manifest) *studiov1.Project {
	return &studiov1.Project{Id: m.ID, Title: m.Title, Description: m.Description, CreatedAt: m.CreatedAt, UpdatedAt: m.UpdatedAt, AppVersion: m.AppVersion}
}

func toVersion(v project.Version) *studiov1.AppVersion {
	return &studiov1.AppVersion{Version: v.Version, SavedAt: v.SavedAt, Note: v.Note, Author: v.Author}
}

func (s *Service) refuseWhenRunOnly() error {
	if s.setup().RunOnly {
		return connect.NewError(connect.CodePermissionDenied, errRunOnly)
	}
	return nil
}

func (s *Service) ListProjects(context.Context, *connect.Request[studiov1.ListProjectsRequest]) (*connect.Response[studiov1.ListProjectsResponse], error) {
	list, err := s.rt.Store.List()
	if err != nil {
		return nil, fail(err)
	}
	out := &studiov1.ListProjectsResponse{}
	for _, m := range list {
		out.Projects = append(out.Projects, toProject(m))
	}
	return connect.NewResponse(out), nil
}

func (s *Service) CreateProject(_ context.Context, req *connect.Request[studiov1.CreateProjectRequest]) (*connect.Response[studiov1.CreateProjectResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	m, err := s.rt.Store.Create(req.Msg.GetTitle(), req.Msg.GetDescription())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.CreateProjectResponse{Project: toProject(m)}), nil
}

func (s *Service) GetProject(_ context.Context, req *connect.Request[studiov1.GetProjectRequest]) (*connect.Response[studiov1.GetProjectResponse], error) {
	m, err := s.rt.Store.Get(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	doc, err := s.rt.Store.App(m.ID)
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.GetProjectResponse{Project: toProject(m), AppJson: string(doc)}), nil
}

func (s *Service) DeleteProject(_ context.Context, req *connect.Request[studiov1.DeleteProjectRequest]) (*connect.Response[studiov1.DeleteProjectResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	id := req.Msg.GetProjectId()
	if _, err := s.rt.Store.Dir(id); err != nil {
		return nil, fail(err)
	}
	s.rt.Forget(id)
	if err := s.rt.Store.Delete(id); err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.DeleteProjectResponse{}), nil
}

func (s *Service) SaveApp(_ context.Context, req *connect.Request[studiov1.SaveAppRequest]) (*connect.Response[studiov1.SaveAppResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	v, err := s.rt.SaveApp(req.Msg.GetProjectId(), req.Msg.GetAppJson(), req.Msg.GetNote())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.SaveAppResponse{Version: v.Version}), nil
}

func (s *Service) ListAppVersions(_ context.Context, req *connect.Request[studiov1.ListAppVersionsRequest]) (*connect.Response[studiov1.ListAppVersionsResponse], error) {
	versions, err := s.rt.Store.Versions(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	out := &studiov1.ListAppVersionsResponse{}
	for _, v := range versions {
		out.Versions = append(out.Versions, toVersion(v))
	}
	return connect.NewResponse(out), nil
}

func (s *Service) GetAppVersion(_ context.Context, req *connect.Request[studiov1.GetAppVersionRequest]) (*connect.Response[studiov1.GetAppVersionResponse], error) {
	v, doc, err := s.rt.Store.Version(req.Msg.GetProjectId(), req.Msg.GetVersion())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.GetAppVersionResponse{Version: toVersion(*v), AppJson: string(doc)}), nil
}

func (s *Service) Watch(ctx context.Context, req *connect.Request[studiov1.WatchRequest], stream *connect.ServerStream[studiov1.WatchResponse]) error {
	p, err := s.rt.Project(req.Msg.GetProjectId())
	if err != nil {
		return fail(err)
	}
	// A process that only runs apps never checks documents, whatever the caller says.
	events, cancel := p.Hub.Subscribe(req.Msg.GetChecks() && !s.setup().RunOnly)
	defer cancel()
	for {
		select {
		case <-ctx.Done():
			return nil
		case ev := <-events:
			if err := stream.Send(ev); err != nil {
				return err
			}
		}
	}
}

func (s *Service) AnswerCheck(_ context.Context, req *connect.Request[studiov1.AnswerCheckRequest]) (*connect.Response[studiov1.AnswerCheckResponse], error) {
	p, err := s.rt.Project(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	if err := p.Hub.Answer(req.Msg.GetCheckId(), req.Msg.GetProblems()); err != nil {
		return nil, connect.NewError(connect.CodeNotFound, err)
	}
	return connect.NewResponse(&studiov1.AnswerCheckResponse{}), nil
}

func (s *Service) GetContext(_ context.Context, req *connect.Request[studiov1.GetContextRequest]) (*connect.Response[studiov1.GetContextResponse], error) {
	notes, err := s.rt.Store.Context(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.GetContextResponse{Notes: notes}), nil
}

func (s *Service) SaveContext(_ context.Context, req *connect.Request[studiov1.SaveContextRequest]) (*connect.Response[studiov1.SaveContextResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	if err := s.rt.SaveContext(req.Msg.GetProjectId(), req.Msg.GetNotes()); err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.SaveContextResponse{}), nil
}

func (s *Service) GetConversation(_ context.Context, req *connect.Request[studiov1.GetConversationRequest]) (*connect.Response[studiov1.GetConversationResponse], error) {
	doc, err := s.rt.Store.Conversation(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.GetConversationResponse{Json: doc}), nil
}

func (s *Service) SaveConversation(_ context.Context, req *connect.Request[studiov1.SaveConversationRequest]) (*connect.Response[studiov1.SaveConversationResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	if err := s.rt.Store.SaveConversation(req.Msg.GetProjectId(), req.Msg.GetJson()); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&studiov1.SaveConversationResponse{}), nil
}

func (s *Service) ListChanges(_ context.Context, req *connect.Request[studiov1.ListChangesRequest]) (*connect.Response[studiov1.ListChangesResponse], error) {
	changes, err := s.rt.Store.Changes(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	out := &studiov1.ListChangesResponse{}
	for _, c := range changes {
		out.Changes = append(out.Changes, &studiov1.Change{Number: c.Number, AppliedAt: c.AppliedAt, Summary: c.Summary, Sql: c.SQL})
	}
	return connect.NewResponse(out), nil
}

// who is the person a change made in the window is recorded under.
func who(ctx context.Context) context.Context {
	if name := studio.Person(ctx); name != "" {
		return studio.WithActor(ctx, name)
	}
	return studio.WithActor(ctx, Person())
}

func (s *Service) ListConnections(_ context.Context, req *connect.Request[studiov1.ListConnectionsRequest]) (*connect.Response[studiov1.ListConnectionsResponse], error) {
	list, err := s.rt.Connections(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	out := &studiov1.ListConnectionsResponse{}
	for _, c := range list {
		out.Connections = append(out.Connections, &studiov1.Connection{Name: c.Name, Kind: c.Kind, Url: c.URL, System: c.System, User: c.User, Database: c.Database,
			Header: c.Header, File: c.File, Secret: c.Secret, Write: c.Write, Problem: c.Problem, SecretSet: s.rt.SecretSet(c), Command: c.Command, Args: c.Args, Env: c.Env})
	}
	return connect.NewResponse(out), nil
}

func (s *Service) AddConnection(ctx context.Context, req *connect.Request[studiov1.AddConnectionRequest]) (*connect.Response[studiov1.AddConnectionResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	c := req.Msg.GetConnection()
	trim := strings.TrimSpace
	summary, err := s.rt.Connect(who(ctx), req.Msg.GetProjectId(), studio.Connection{Name: trim(c.GetName()), Kind: c.GetKind(), URL: trim(c.GetUrl()), System: trim(c.GetSystem()),
		User: trim(c.GetUser()), Database: trim(c.GetDatabase()), Header: trim(c.GetHeader()), File: trim(c.GetFile()), Secret: trim(c.GetSecret()), Write: c.GetWrite(), Command: trim(c.GetCommand()), Args: c.GetArgs(), Env: c.GetEnv()})
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.AddConnectionResponse{Summary: summary}), nil
}

func (s *Service) RemoveConnection(ctx context.Context, req *connect.Request[studiov1.RemoveConnectionRequest]) (*connect.Response[studiov1.RemoveConnectionResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	summary, err := s.rt.Disconnect(who(ctx), req.Msg.GetProjectId(), req.Msg.GetName())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.RemoveConnectionResponse{Summary: summary}), nil
}

func (s *Service) GetSetup(ctx context.Context, _ *connect.Request[studiov1.GetSetupRequest]) (*connect.Response[studiov1.GetSetupResponse], error) {
	st := s.setup()
	out := &studiov1.GetSetupResponse{LoomUrl: st.LoomURL, LoomAgentId: st.LoomAgentID, LoomProblem: st.LoomProblem, Workspace: s.rt.Store.Root(), RunOnly: st.RunOnly, Version: st.Version,
		ProjectId: s.rt.Store.Single(), SignedInAs: studio.Person(ctx), Platform: handover.Host()}
	if st.SignIn {
		// Loom listens on the server's own machine; the window reaches it through this server, at this path.
		// Where the folder is on the server is not the business of a person signed in from elsewhere.
		out.Workspace = ""
		if st.LoomURL != "" {
			out.LoomUrl = LoomPath
		}
	}
	return connect.NewResponse(out), nil
}

// SetPlugins gives the service the plugin manager; without one a project carries no plugins.
func (s *Service) SetPlugins(m *plugins.Manager) { s.plugins = m }

var errNoPlugins = errors.New("this Studio takes no plugins")

func (s *Service) ListPlugins(_ context.Context, req *connect.Request[studiov1.ListPluginsRequest]) (*connect.Response[studiov1.ListPluginsResponse], error) {
	if s.plugins == nil {
		return connect.NewResponse(&studiov1.ListPluginsResponse{}), nil
	}
	list, err := s.plugins.List(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.ListPluginsResponse{Plugins: list}), nil
}

func (s *Service) InstallPlugin(ctx context.Context, req *connect.Request[studiov1.InstallPluginRequest]) (*connect.Response[studiov1.InstallPluginResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	if s.plugins == nil {
		return nil, fail(errNoPlugins)
	}
	p, summary, err := s.plugins.Install(who(ctx), req.Msg.GetProjectId(), req.Msg.GetSource(), strings.TrimSpace(req.Msg.GetSecret()))
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.InstallPluginResponse{Plugin: p, Summary: summary}), nil
}

func (s *Service) RemovePlugin(ctx context.Context, req *connect.Request[studiov1.RemovePluginRequest]) (*connect.Response[studiov1.RemovePluginResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	if s.plugins == nil {
		return nil, fail(errNoPlugins)
	}
	summary, err := s.plugins.Remove(who(ctx), req.Msg.GetProjectId(), req.Msg.GetName())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.RemovePluginResponse{Summary: summary}), nil
}

func (s *Service) ConnectPluginServer(ctx context.Context, req *connect.Request[studiov1.ConnectPluginServerRequest]) (*connect.Response[studiov1.ConnectPluginServerResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	if s.plugins == nil {
		return nil, fail(errNoPlugins)
	}
	summary, err := s.plugins.Connect(who(ctx), req.Msg.GetProjectId(), req.Msg.GetPlugin(), req.Msg.GetServer())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.ConnectPluginServerResponse{Summary: summary}), nil
}

// SetServices gives the service its supervisor; without one a project has no services.
func (s *Service) SetServices(sup *services.Supervisor) { s.services = sup }

var errNoServices = errors.New("this Studio runs no services")

func (s *Service) ListServices(_ context.Context, req *connect.Request[studiov1.ListServicesRequest]) (*connect.Response[studiov1.ListServicesResponse], error) {
	if _, err := s.rt.Store.Dir(req.Msg.GetProjectId()); err != nil {
		return nil, fail(err)
	}
	out := &studiov1.ListServicesResponse{}
	if s.services != nil {
		list, err := s.services.List(req.Msg.GetProjectId())
		if err != nil {
			return nil, fail(err)
		}
		out.Services = list
	}
	return connect.NewResponse(out), nil
}

func (s *Service) service(id, name string) (*studiov1.Service, error) {
	list, err := s.services.List(id)
	if err != nil {
		return nil, fail(err)
	}
	for _, one := range list {
		if one.GetName() == name {
			return one, nil
		}
	}
	return nil, connect.NewError(connect.CodeNotFound, fmt.Errorf("there is no service named %q", name))
}

// ApproveService is a person's yes to a service's code as they read it. Only this call approves: no tool an
// agent has does. A process that only runs the app keeps the approvals it was handed over with.
func (s *Service) ApproveService(ctx context.Context, req *connect.Request[studiov1.ApproveServiceRequest]) (*connect.Response[studiov1.ApproveServiceResponse], error) {
	if err := s.refuseWhenRunOnly(); err != nil {
		return nil, err
	}
	if s.services == nil {
		return nil, connect.NewError(connect.CodeUnimplemented, errNoServices)
	}
	if _, err := s.services.Approve(who(ctx), req.Msg.GetProjectId(), req.Msg.GetName(), req.Msg.GetDigest()); err != nil {
		return nil, fail(err)
	}
	one, err := s.service(req.Msg.GetProjectId(), req.Msg.GetName())
	if err != nil {
		return nil, err
	}
	return connect.NewResponse(&studiov1.ApproveServiceResponse{Service: one}), nil
}

// SetServiceRunning starts or stops a service. Starting builds it first, which can take a while.
func (s *Service) SetServiceRunning(ctx context.Context, req *connect.Request[studiov1.SetServiceRunningRequest]) (*connect.Response[studiov1.SetServiceRunningResponse], error) {
	if s.services == nil {
		return nil, connect.NewError(connect.CodeUnimplemented, errNoServices)
	}
	id, name := req.Msg.GetProjectId(), req.Msg.GetName()
	var err error
	if req.Msg.GetRunning() {
		err = s.services.Start(who(ctx), id, name)
	} else {
		err = s.services.Stop(who(ctx), id, name)
	}
	if err != nil {
		return nil, fail(err)
	}
	one, err := s.service(id, name)
	if err != nil {
		return nil, err
	}
	return connect.NewResponse(&studiov1.SetServiceRunningResponse{Service: one}), nil
}

func (s *Service) GetServiceLog(_ context.Context, req *connect.Request[studiov1.GetServiceLogRequest]) (*connect.Response[studiov1.GetServiceLogResponse], error) {
	if _, err := s.rt.Store.Dir(req.Msg.GetProjectId()); err != nil {
		return nil, fail(err)
	}
	out := &studiov1.GetServiceLogResponse{}
	if s.services != nil {
		out.Lines = s.services.Log(req.Msg.GetProjectId(), req.Msg.GetName())
	}
	return connect.NewResponse(out), nil
}
