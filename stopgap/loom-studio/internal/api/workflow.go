package api

import (
	"context"
	"os/user"

	"connectrpc.com/connect"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/gen/studio/v1/studiov1connect"
	"github.com/teradata-labs/loom-studio/internal/studio"
	"github.com/teradata-labs/loom-studio/internal/toolbox"
	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// Person is who is at the window: the name this computer knows them by.
// Studio on a desktop has one person and no sign-in of its own.
func Person() string {
	if u, err := user.Current(); err == nil {
		if u.Name != "" {
			return u.Name
		}
		if u.Username != "" {
			return u.Username
		}
	}
	return "the person at this computer"
}

// Workflows implements WorkflowService and ToolboxService for the window.
type Workflows struct {
	studiov1connect.UnimplementedWorkflowServiceHandler
	studiov1connect.UnimplementedToolboxServiceHandler
	rt      *studio.Runtime
	manager *workflow.Manager
	toolbox *toolbox.Toolbox
	setup   func() Setup
	person  func() string
}

// NewWorkflows makes the service. Every change it makes is in the name of the person at the window.
func NewWorkflows(rt *studio.Runtime, manager *workflow.Manager, box *toolbox.Toolbox, setup func() Setup) *Workflows {
	return &Workflows{rt: rt, manager: manager, toolbox: box, setup: setup, person: Person}
}

func (s *Workflows) as(ctx context.Context) context.Context {
	if name := studio.Person(ctx); name != "" {
		return studio.WithActor(ctx, name)
	}
	return studio.WithActor(ctx, s.person())
}

func (s *Workflows) changes() error {
	if s.setup().RunOnly {
		return connect.NewError(connect.CodePermissionDenied, errRunOnly)
	}
	return nil
}

func (s *Workflows) GetWorkflow(_ context.Context, req *connect.Request[studiov1.GetWorkflowRequest]) (*connect.Response[studiov1.GetWorkflowResponse], error) {
	w, err := s.manager.Workflow(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.GetWorkflowResponse{Workflow: w}), nil
}

func (s *Workflows) SaveWorkflow(ctx context.Context, req *connect.Request[studiov1.SaveWorkflowRequest]) (*connect.Response[studiov1.SaveWorkflowResponse], error) {
	if err := s.changes(); err != nil {
		return nil, err
	}
	w, err := s.manager.Save(s.as(ctx), req.Msg.GetProjectId(), req.Msg.GetWorkflow(), req.Msg.GetNote())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.SaveWorkflowResponse{Workflow: w}), nil
}

// StartRun is allowed in a run-only process: running the workflow is what a finished project is left behind to do.
func (s *Workflows) StartRun(ctx context.Context, req *connect.Request[studiov1.StartRunRequest]) (*connect.Response[studiov1.StartRunResponse], error) {
	run, err := s.manager.Start(s.as(ctx), req.Msg.GetProjectId(), req.Msg.GetParameters())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.StartRunResponse{Run: run}), nil
}

func (s *Workflows) GetRun(_ context.Context, req *connect.Request[studiov1.GetRunRequest]) (*connect.Response[studiov1.GetRunResponse], error) {
	run, err := s.manager.Run(req.Msg.GetProjectId(), req.Msg.GetNumber())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.GetRunResponse{Run: run}), nil
}

func (s *Workflows) ListRuns(_ context.Context, req *connect.Request[studiov1.ListRunsRequest]) (*connect.Response[studiov1.ListRunsResponse], error) {
	runs, err := s.manager.Runs(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.ListRunsResponse{Runs: runs}), nil
}

func (s *Workflows) CancelRun(ctx context.Context, req *connect.Request[studiov1.CancelRunRequest]) (*connect.Response[studiov1.CancelRunResponse], error) {
	run, err := s.manager.Cancel(s.as(ctx), req.Msg.GetProjectId(), req.Msg.GetNumber())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.CancelRunResponse{Run: run}), nil
}

func (s *Workflows) AnswerStep(ctx context.Context, req *connect.Request[studiov1.AnswerStepRequest]) (*connect.Response[studiov1.AnswerStepResponse], error) {
	m := req.Msg
	run, err := s.manager.Answer(s.as(ctx), m.GetProjectId(), m.GetNumber(), m.GetStepId(), m.GetDigest(), m.GetApprove(), m.GetReason())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.AnswerStepResponse{Run: run}), nil
}

func (s *Workflows) ListAudit(_ context.Context, req *connect.Request[studiov1.ListAuditRequest]) (*connect.Response[studiov1.ListAuditResponse], error) {
	entries, err := s.rt.Store.Audit(req.Msg.GetProjectId(), int(req.Msg.GetLimit()))
	if err != nil {
		return nil, fail(err)
	}
	out := &studiov1.ListAuditResponse{}
	for _, e := range entries {
		out.Entries = append(out.Entries, &studiov1.AuditEntry{At: e.At, Actor: e.Actor, Action: e.Action, Subject: e.Subject, Summary: e.Summary, Digest: e.Digest})
	}
	return connect.NewResponse(out), nil
}

func (s *Workflows) ListIngredients(context.Context, *connect.Request[studiov1.ListIngredientsRequest]) (*connect.Response[studiov1.ListIngredientsResponse], error) {
	return connect.NewResponse(&studiov1.ListIngredientsResponse{Ingredients: toolbox.Ingredients()}), nil
}

func (s *Workflows) ListRecipes(_ context.Context, req *connect.Request[studiov1.ListRecipesRequest]) (*connect.Response[studiov1.ListRecipesResponse], error) {
	recipes, err := s.toolbox.Recipes(req.Msg.GetProjectId())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.ListRecipesResponse{Recipes: recipes}), nil
}

func (s *Workflows) GetRecipe(_ context.Context, req *connect.Request[studiov1.GetRecipeRequest]) (*connect.Response[studiov1.GetRecipeResponse], error) {
	r, err := s.toolbox.Recipe(req.Msg.GetProjectId(), req.Msg.GetId())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.GetRecipeResponse{Recipe: r}), nil
}

func (s *Workflows) ApplyRecipe(ctx context.Context, req *connect.Request[studiov1.ApplyRecipeRequest]) (*connect.Response[studiov1.ApplyRecipeResponse], error) {
	if err := s.changes(); err != nil {
		return nil, err
	}
	w, err := s.toolbox.Apply(s.as(ctx), req.Msg.GetProjectId(), req.Msg.GetRecipeId())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.ApplyRecipeResponse{Workflow: w}), nil
}

func (s *Workflows) SaveRecipe(ctx context.Context, req *connect.Request[studiov1.SaveRecipeRequest]) (*connect.Response[studiov1.SaveRecipeResponse], error) {
	if err := s.changes(); err != nil {
		return nil, err
	}
	m := req.Msg
	r, err := s.toolbox.Save(s.as(ctx), m.GetProjectId(), m.GetId(), m.GetTitle(), m.GetProblem())
	if err != nil {
		return nil, fail(err)
	}
	return connect.NewResponse(&studiov1.SaveRecipeResponse{Recipe: r}), nil
}
