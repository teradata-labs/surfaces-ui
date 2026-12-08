package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"connectrpc.com/connect"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/gen/studio/v1/studiov1connect"
	"github.com/teradata-labs/loom-studio/internal/api"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

type noDB struct{}

func (noDB) Tables(context.Context) ([]studio.Table, error)          { return nil, nil }
func (noDB) Describe(context.Context, string) (*studio.Table, error) { return nil, nil }
func (noDB) Select(context.Context, string, int) ([]string, [][]any, bool, error) {
	return nil, nil, false, nil
}
func (noDB) Change(context.Context, string) (string, error)             { return "", nil }
func (noDB) Exec(context.Context, []studio.Statement) (int64, error)    { return 0, nil }
func (noDB) Try(context.Context, []studio.Statement) error              { return nil }
func (noDB) Attach(context.Context, string, string, string, bool) error { return nil }
func (noDB) Detach(context.Context, string) error                       { return nil }
func (noDB) ImportFile(context.Context, string, string) (int64, error)  { return 0, nil }
func (noDB) Close() error                                               { return nil }
func (noDB) Mounts() []studio.Mount {
	return []studio.Mount{{Path: "/surfaces.v1.QueryService/", Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("query:" + r.URL.Path))
	})}}
}

func start(t *testing.T, setup api.Setup, token string) (*httptest.Server, *studio.Runtime) {
	t.Helper()
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rt := studio.NewRuntime(store, func(string) (studio.Database, error) { return noDB{}, nil })
	srv := httptest.NewServer(New(Options{
		Runtime: rt, Setup: func() api.Setup { return setup }, ToolsToken: token,
		Window:         fstest.MapFS{"index.html": {Data: []byte("<title>Loom Studio</title>")}},
		AllowedOrigins: []string{"http://localhost:5230"},
	}))
	t.Cleanup(srv.Close)
	return srv, rt
}

func get(t *testing.T, srv *httptest.Server, method, path string, headers map[string]string) (int, string, http.Header) {
	t.Helper()
	req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader("{}"))
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body := new(strings.Builder)
	buf := make([]byte, 4096)
	for {
		n, err := res.Body.Read(buf)
		body.Write(buf[:n])
		if err != nil {
			break
		}
	}
	return res.StatusCode, body.String(), res.Header
}

func TestWindowAPIAndProjectServices(t *testing.T) {
	srv, _ := start(t, api.Setup{LoomProblem: "Loom is not set up"}, "tok")
	if code, body, _ := get(t, srv, "GET", "/", nil); code != 200 || !strings.Contains(body, "Loom Studio") {
		t.Fatalf("window: %d %s", code, body)
	}
	client := studiov1connect.NewStudioServiceClient(srv.Client(), srv.URL)
	ctx := context.Background()
	created, err := client.CreateProject(ctx, connect.NewRequest(&studiov1.CreateProjectRequest{Title: "Account desk"}))
	if err != nil {
		t.Fatal(err)
	}
	id := created.Msg.GetProject().GetId()
	got, err := client.GetProject(ctx, connect.NewRequest(&studiov1.GetProjectRequest{ProjectId: id}))
	if err != nil || !strings.Contains(got.Msg.GetAppJson(), "This app is empty") {
		t.Fatalf("GetProject: %v", err)
	}
	if _, err := client.GetProject(ctx, connect.NewRequest(&studiov1.GetProjectRequest{ProjectId: "nope"})); connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("missing project: %v", err)
	}
	saved, err := client.SaveApp(ctx, connect.NewRequest(&studiov1.SaveAppRequest{ProjectId: id, AppJson: `{"id":"a","title":"Desk"}`, Note: "By hand"}))
	if err != nil || saved.Msg.GetVersion() != 2 {
		t.Fatalf("SaveApp: %v %v", saved, err)
	}
	versions, _ := client.ListAppVersions(ctx, connect.NewRequest(&studiov1.ListAppVersionsRequest{ProjectId: id}))
	if len(versions.Msg.GetVersions()) != 2 || versions.Msg.GetVersions()[0].GetAuthor() != "person" {
		t.Fatalf("versions: %v", versions.Msg)
	}
	setup, _ := client.GetSetup(ctx, connect.NewRequest(&studiov1.GetSetupRequest{}))
	if setup.Msg.GetLoomProblem() != "Loom is not set up" {
		t.Fatalf("setup: %v", setup.Msg)
	}

	if code, body, _ := get(t, srv, "POST", "/p/"+id+"/surfaces.v1.QueryService/Execute", nil); code != 200 || body != "query:/surfaces.v1.QueryService/Execute" {
		t.Fatalf("project service: %d %s", code, body)
	}
	for _, path := range []string{"/p/nope/surfaces.v1.QueryService/Execute", "/p/../x/surfaces.v1.QueryService/Execute", "/p/" + id + "/other.Service/X", "/p/" + id} {
		if code, _, _ := get(t, srv, "POST", path, nil); code != 404 && code != 301 && code != 307 {
			t.Errorf("%s: %d, want not found", path, code)
		}
	}
}

func TestToolsNeedTheToken(t *testing.T) {
	srv, _ := start(t, api.Setup{}, "tok")
	if code, _, _ := get(t, srv, "POST", "/mcp", nil); code != 401 {
		t.Fatalf("no token: %d", code)
	}
	if code, _, _ := get(t, srv, "POST", "/mcp", map[string]string{"Authorization": "Bearer wrong"}); code != 401 {
		t.Fatalf("wrong token: %d", code)
	}
	if code, _, _ := get(t, srv, "POST", "/mcp", map[string]string{"Authorization": "Bearer tok", "Content-Type": "application/json", "Accept": "application/json, text/event-stream"}); code == 401 || code == 404 {
		t.Fatalf("right token: %d", code)
	}
	off, _ := start(t, api.Setup{}, "")
	if code, body, _ := get(t, off, "POST", "/mcp", map[string]string{"Authorization": "Bearer "}); code == 200 && !strings.Contains(body, "Loom Studio") {
		t.Fatalf("tools answered with no token set: %d %s", code, body)
	}
}

func TestRunOnlyOffersNoBuilding(t *testing.T) {
	srv, rt := start(t, api.Setup{RunOnly: true}, "tok")
	m, _ := rt.Store.Create("Desk", "")
	client := studiov1connect.NewStudioServiceClient(srv.Client(), srv.URL)
	ctx := context.Background()
	if _, err := client.SaveApp(ctx, connect.NewRequest(&studiov1.SaveAppRequest{ProjectId: m.ID, AppJson: `{}`})); connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("SaveApp: %v", err)
	}
	if _, err := client.CreateProject(ctx, connect.NewRequest(&studiov1.CreateProjectRequest{Title: "X"})); connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("CreateProject: %v", err)
	}
	if _, err := client.DeleteProject(ctx, connect.NewRequest(&studiov1.DeleteProjectRequest{ProjectId: m.ID})); connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("DeleteProject: %v", err)
	}
	if code, body, _ := get(t, srv, "POST", "/mcp", map[string]string{"Authorization": "Bearer tok"}); code == 200 && !strings.Contains(body, "Loom Studio") {
		t.Fatalf("tools are offered by a run-only process: %d", code)
	}
	if _, err := client.GetProject(ctx, connect.NewRequest(&studiov1.GetProjectRequest{ProjectId: m.ID})); err != nil {
		t.Fatalf("reading is still allowed: %v", err)
	}
}

func TestOtherOriginsAreRefused(t *testing.T) {
	srv, _ := start(t, api.Setup{}, "tok")
	path := "/studio.v1.StudioService/ListProjects"
	json := map[string]string{"Content-Type": "application/json"}
	with := func(origin string) map[string]string {
		h := map[string]string{"Origin": origin}
		for k, v := range json {
			h[k] = v
		}
		return h
	}
	if code, _, _ := get(t, srv, "POST", path, with("https://evil.example")); code != 403 {
		t.Fatalf("another site: %d", code)
	}
	if code, _, h := get(t, srv, "POST", path, with("http://localhost:5230")); code != 200 || h.Get("Access-Control-Allow-Origin") != "http://localhost:5230" {
		t.Fatalf("the allowed origin: %d %v", code, h)
	}
	if code, _, _ := get(t, srv, "OPTIONS", path, with("http://localhost:5230")); code != 204 {
		t.Fatalf("preflight: %d", code)
	}
	if code, _, _ := get(t, srv, "POST", path, with(srv.URL)); code != 200 {
		t.Fatalf("the server's own origin: %d", code)
	}
	if code, _, _ := get(t, srv, "POST", path, json); code != 200 {
		t.Fatalf("no origin: %d", code)
	}
}

func TestLocalOnly(t *testing.T) {
	for addr, want := range map[string]bool{"127.0.0.1:5240": true, "localhost:0": true, "[::1]:80": true, "0.0.0.0:80": false, ":80": false, "10.0.0.4:80": false} {
		if LocalOnly(addr) != want {
			t.Errorf("LocalOnly(%q) = %v", addr, !want)
		}
	}
}
