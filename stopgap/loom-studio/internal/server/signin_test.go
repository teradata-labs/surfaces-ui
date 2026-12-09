package server

import (
	"context"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/teradata-labs/loom-studio/internal/api"
	"github.com/teradata-labs/loom-studio/internal/handover"
	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

const password = "a long enough password"

func basic(name, pass string) map[string]string {
	return map[string]string{"Authorization": "Basic " + base64.StdEncoding.EncodeToString([]byte(name+":"+pass)), "Content-Type": "application/json"}
}

func signedIn(t *testing.T, loomURL string) (*httptest.Server, *studio.Runtime) {
	t.Helper()
	store, err := project.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rt := studio.NewRuntime(store, func(string) (studio.Database, error) { return noDB{}, nil })
	setup := api.Setup{LoomURL: loomURL, LoomAgentID: "studio", SignIn: true}
	srv := httptest.NewServer(New(Options{
		Runtime: rt, Setup: func() api.Setup { return setup }, ToolsToken: "tools-token", Password: password,
		Window: fstest.MapFS{"index.html": {Data: []byte("<title>Loom Studio</title>")}},
		Export: func(context.Context, string, api.ExportOptions) (*handover.Result, error) {
			return nil, errors.New("the export ran")
		},
	}))
	t.Cleanup(srv.Close)
	return srv, rt
}

func TestSignIn(t *testing.T) {
	srv, _ := signedIn(t, "")
	for _, path := range []string{"/", "/studio.v1.StudioService/GetSetup", "/p/x/surfaces.v1.QueryService/Execute", "/loom/v1/agents"} {
		code, _, header := get(t, srv, http.MethodPost, path, nil)
		if code != http.StatusUnauthorized || !strings.HasPrefix(header.Get("WWW-Authenticate"), "Basic ") {
			t.Errorf("%s without a sign-in: %d %q", path, code, header.Get("WWW-Authenticate"))
		}
	}
	for name, headers := range map[string]map[string]string{
		"a wrong password":  basic("Dana", "not the password"),
		"no name":           basic("  ", password),
		"the agent's name":  basic("Agent", password),
		"a name of control": basic("Da\x07na", password),
		"a very long name":  basic(strings.Repeat("n", MaxName+1), password),
	} {
		if code, _, _ := get(t, srv, http.MethodPost, "/studio.v1.StudioService/GetSetup", headers); code != http.StatusUnauthorized {
			t.Errorf("%s was let in: %d", name, code)
		}
	}
	code, body, _ := get(t, srv, http.MethodPost, "/studio.v1.StudioService/GetSetup", basic("Dana  Reyes", password))
	if code != http.StatusOK || !strings.Contains(body, `"signedInAs":"Dana Reyes"`) {
		t.Fatalf("signed in: %d %s", code, body)
	}
	if strings.Contains(body, "workspace") {
		t.Errorf("a person signed in from elsewhere is told where the folder is: %s", body)
	}
	// A platform learns that the process is up without a sign-in, and learns nothing else; only by asking, not by sending.
	if code, body, _ := get(t, srv, http.MethodGet, HealthPath, nil); code != http.StatusOK || body != "ok\n" {
		t.Errorf("health: %d %q", code, body)
	}
	if code, _, _ := get(t, srv, http.MethodPost, HealthPath, nil); code != http.StatusUnauthorized {
		t.Errorf("a POST to the health path was let in: %d", code)
	}
	// The tools keep their own token and need no person.
	if code, _, _ := get(t, srv, http.MethodPost, "/mcp", nil); code != http.StatusUnauthorized {
		t.Errorf("the tools without their token: %d", code)
	}
	if code, _, header := get(t, srv, http.MethodPost, "/mcp", map[string]string{"Authorization": "Bearer tools-token"}); code == http.StatusUnauthorized {
		t.Errorf("the tools with their token: %d %q", code, header.Get("WWW-Authenticate"))
	}
	// A folder is written on the server's own machine: not for a person signed in from elsewhere.
	code, body, _ = get(t, srv, http.MethodPost, "/studio.v1.StudioService/ExportProject", basic("Dana", password))
	if code == http.StatusOK || strings.Contains(body, "the export ran") {
		t.Errorf("a signed-in person exported a project: %d %s", code, body)
	}
}

func TestSignedInPeopleReachTheAgentThroughStudio(t *testing.T) {
	var seen *http.Request
	loom := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.Clone(context.Background())
		_, _ = w.Write([]byte("from loom"))
	}))
	defer loom.Close()
	srv, _ := signedIn(t, loom.URL)

	code, body, _ := get(t, srv, http.MethodPost, "/studio.v1.StudioService/GetSetup", basic("Dana", password))
	if code != http.StatusOK || !strings.Contains(body, `"loomUrl":"/loom"`) || strings.Contains(body, loom.URL) {
		t.Fatalf("setup: %d %s", code, body)
	}
	code, body, _ = get(t, srv, http.MethodPost, "/loom/v1/agents/studio/sessions?x=1", basic("Dana", password))
	if code != http.StatusOK || body != "from loom" {
		t.Fatalf("through Studio: %d %s", code, body)
	}
	if seen.URL.Path != "/v1/agents/studio/sessions" || seen.URL.RawQuery != "x=1" {
		t.Errorf("Loom was asked for %s?%s", seen.URL.Path, seen.URL.RawQuery)
	}
	if seen.Header.Get("Authorization") != "" {
		t.Error("the person's password was passed on to Loom")
	}
}

func TestOneProject(t *testing.T) {
	srv, rt := start(t, api.Setup{}, "")
	kept, err := rt.Store.Create("Kept", "")
	if err != nil {
		t.Fatal(err)
	}
	other, err := rt.Store.Create("Other", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := rt.Store.Only("nothing-here"); err == nil {
		t.Fatal("a project that is not there was chosen")
	}
	if err := rt.Store.Only(kept.ID); err != nil {
		t.Fatal(err)
	}
	json := map[string]string{"Content-Type": "application/json"}
	post := func(method, body string) (int, string) {
		req, _ := http.NewRequest(http.MethodPost, srv.URL+"/studio.v1.StudioService/"+method, strings.NewReader(body))
		req.Header.Set("Content-Type", json["Content-Type"])
		res, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		buf := new(strings.Builder)
		b := make([]byte, 4096)
		for {
			n, err := res.Body.Read(b)
			buf.Write(b[:n])
			if err != nil {
				break
			}
		}
		return res.StatusCode, buf.String()
	}
	if code, body := post("GetSetup", "{}"); code != http.StatusOK || !strings.Contains(body, `"projectId":"kept"`) {
		t.Errorf("setup: %d %s", code, body)
	}
	if code, body := post("ListProjects", "{}"); code != http.StatusOK || !strings.Contains(body, `"id":"kept"`) || strings.Contains(body, other.ID) {
		t.Errorf("projects: %d %s", code, body)
	}
	if code, _ := post("GetProject", `{"projectId":"other"}`); code != http.StatusNotFound {
		t.Errorf("the other project: %d", code)
	}
	if code, _, _ := get(t, srv, http.MethodPost, "/p/other/surfaces.v1.QueryService/Execute", json); code != http.StatusNotFound {
		t.Errorf("the other project's data: %d", code)
	}
	if code, body := post("CreateProject", `{"title":"New"}`); code == http.StatusOK || !strings.Contains(body, "serves one project") {
		t.Errorf("a project was made: %d %s", code, body)
	}
	if code, body := post("DeleteProject", `{"projectId":"kept"}`); code == http.StatusOK || !strings.Contains(body, "serves one project") {
		t.Errorf("the project was deleted: %d %s", code, body)
	}
	if code, body := post("ExportProject", `{"projectId":"kept"}`); code == http.StatusOK {
		t.Errorf("the one project was handed over again: %d %s", code, body)
	}
	if _, err := rt.Store.Get(kept.ID); err != nil {
		t.Errorf("the project is gone: %v", err)
	}
}

func TestAPersonAddsAConnection(t *testing.T) {
	srv, rt := start(t, api.Setup{}, "")
	m, err := rt.Store.Create("Kept", "")
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("TEAM_HOOK", "https://hooks.example.com/services/T000/B000/very-secret")
	json := map[string]string{"Content-Type": "application/json"}
	call := func(method, body string) (int, string) {
		req, _ := http.NewRequest(http.MethodPost, srv.URL+"/studio.v1.StudioService/"+method, strings.NewReader(body))
		req.Header.Set("Content-Type", json["Content-Type"])
		res, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		buf := new(strings.Builder)
		b := make([]byte, 4096)
		for {
			n, err := res.Body.Read(b)
			buf.Write(b[:n])
			if err != nil {
				break
			}
		}
		return res.StatusCode, buf.String()
	}
	if code, body := call("AddConnection", `{"projectId":"`+m.ID+`","connection":{"name":"team","kind":"webhook","secret":"https://hooks.example.com/x"}}`); code == http.StatusOK {
		t.Fatalf("an address was taken where a variable's name belongs: %s", body)
	}
	if code, body := call("AddConnection", `{"projectId":"`+m.ID+`","connection":{"name":" team ","kind":"webhook","secret":"TEAM_HOOK"}}`); code != http.StatusOK {
		t.Fatalf("%d %s", code, body)
	}
	code, body := call("ListConnections", `{"projectId":"`+m.ID+`"}`)
	if code != http.StatusOK || !strings.Contains(body, `"name":"team"`) || !strings.Contains(body, `"secret":"TEAM_HOOK"`) || !strings.Contains(body, `"secretSet":true`) {
		t.Fatalf("%d %s", code, body)
	}
	if strings.Contains(body, "very-secret") {
		t.Fatalf("the list holds the secret: %s", body)
	}
	trail, _ := rt.Store.Audit(m.ID, 0)
	if len(trail) == 0 || trail[0].Action != "connection.added" || trail[0].Actor == "agent" || trail[0].Actor == "Studio" {
		t.Errorf("audit: %+v", trail)
	}
	if code, body := call("RemoveConnection", `{"projectId":"`+m.ID+`","name":"team"}`); code != http.StatusOK {
		t.Fatalf("%d %s", code, body)
	}
	if _, body := call("ListConnections", `{"projectId":"`+m.ID+`"}`); strings.Contains(body, "team") {
		t.Errorf("still listed: %s", body)
	}
}
