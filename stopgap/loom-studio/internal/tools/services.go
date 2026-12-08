package tools

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/services"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// maxAnswer is how much of a service's answer an agent is shown.
const maxAnswer = 20_000

type serviceOut struct {
	Name        string          `json:"name"`
	Language    string          `json:"language"`
	Description string          `json:"description"`
	Env         []string        `json:"env"`
	Approved    bool            `json:"approved"`
	Running     bool            `json:"running"`
	Problem     string          `json:"problem,omitempty"`
	Path        string          `json:"path"`
	Files       []services.File `json:"files,omitempty"`
}

type listServicesIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	Service string `json:"service,omitempty" jsonschema:"a service's name, to get its files too; empty lists every service without files"`
}

type listServicesOut struct {
	Services []serviceOut `json:"services"`
}

type writeServiceIn struct {
	Project     string          `json:"project" jsonschema:"the project id"`
	Name        string          `json:"name" jsonschema:"lower case letters, digits and hyphens"`
	Language    string          `json:"language" jsonschema:"go or python"`
	Description string          `json:"description" jsonschema:"what the service does, for the person asked to approve it"`
	Env         []string        `json:"env,omitempty" jsonschema:"NAMES of environment variables the service needs, such as an API key's; never a value"`
	Files       []services.File `json:"files" jsonschema:"every file of the service, each with path and text"`
}

type writeServiceOut struct {
	Kept    bool   `json:"kept"`
	Waiting string `json:"waiting"`
}

type callServiceIn struct {
	Project string         `json:"project" jsonschema:"the project id"`
	Service string         `json:"service" jsonschema:"the service's name"`
	Path    string         `json:"path,omitempty" jsonschema:"the path to POST to, starting with /; /run when empty"`
	Body    map[string]any `json:"body,omitempty" jsonschema:"the JSON body to send"`
}

type callServiceOut struct {
	Answer    string `json:"answer"`
	Truncated bool   `json:"truncated,omitempty"`
}

type serviceLogIn struct {
	Project string `json:"project" jsonschema:"the project id"`
	Service string `json:"service" jsonschema:"the service's name"`
}

type serviceLogOut struct {
	Lines []string `json:"lines"`
}

func toServiceOut(s *studiov1.Service, files bool) serviceOut {
	out := serviceOut{Name: s.GetName(), Language: s.GetLanguage(), Description: s.GetDescription(), Env: s.GetEnv(), Approved: s.GetApproved(),
		Running: s.GetRunning(), Problem: s.GetError(), Path: s.GetPath()}
	if out.Env == nil {
		out.Env = []string{}
	}
	if files {
		for _, f := range s.GetFiles() {
			out.Files = append(out.Files, services.File{Path: f.GetPath(), Text: f.GetText()})
		}
	}
	return out
}

func addServiceTools(server *mcp.Server, sup *services.Supervisor) {
	readOnly := &mcp.ToolAnnotations{ReadOnlyHint: true}
	mcp.AddTool(server, &mcp.Tool{Name: "list_services", Annotations: readOnly,
		Description: "The project's services: small programs of its own, in Go or Python, that do what SQL and the app's components cannot (call an API with logic, parse a file format, score rows with a library, make a document). Each says whether a person approved its code as it is now, and whether it is running. Name one service to get its files."},
		func(_ context.Context, _ *mcp.CallToolRequest, in listServicesIn) (*mcp.CallToolResult, listServicesOut, error) {
			list, err := sup.List(in.Project)
			if err != nil {
				return nil, listServicesOut{}, err
			}
			out := listServicesOut{Services: []serviceOut{}}
			for _, s := range list {
				if in.Service == "" || in.Service == s.GetName() {
					out.Services = append(out.Services, toServiceOut(s, in.Service != ""))
				}
			}
			if in.Service != "" && len(out.Services) == 0 {
				return nil, out, fmt.Errorf("this project has no service %q", in.Service)
			}
			return nil, out, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "write_service",
		Description: "Writes or replaces one service of the project: send every file. Use Go unless a Python library is what the job needs. " +
			"The contract: the service is an HTTP server that listens on 127.0.0.1 at the port in the environment variable PORT, answers GET /health with 200 once it is ready, and takes JSON POSTs. " +
			"A workflow's service step POSTs {\"parameters\": {...}, \"rows\": [{column: value}, ...]} to /run (or the step's path) and loads the answer's {\"rows\": [...]} into a table; the app's pages can reach the service at /p/<project>/services/<name>/. " +
			"DATA_DIR is a folder the service may keep files in. It is given no other environment than the variables named in env (names only; a person sets the values where Studio runs), and it does not have the project's database: hand it rows through a workflow step, and take rows back. " +
			"Go: a main package with go.mod (module name of your choice, go 1.22 or later); only the standard library and pure Go modules, since it is built without cgo so that it can be handed over for any machine; list modules in go.mod and Studio fetches them. " +
			"Python: main.py is run with Python 3; put libraries in requirements.txt, one per line with a version. " +
			"Keep it small and readable: a person reads every line before it runs. Nothing is built or run until a person approves the code in Studio, under Services; you cannot approve it, and changing a file afterwards stops the service and asks for their approval again. " +
			"After writing, tell the person what the service does and that it waits for them to read and approve it."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in writeServiceIn) (*mcp.CallToolResult, writeServiceOut, error) {
			info, err := sup.Write(studio.WithActor(ctx, "agent"), in.Project, services.Definition{Name: in.Name, Language: in.Language, Description: in.Description, Env: in.Env}, in.Files)
			if err != nil {
				return nil, writeServiceOut{}, err
			}
			waiting := "A person must read and approve this code in Studio, under Services, before it is built or run."
			if info.Approved {
				waiting = "The code is as a person approved it."
			}
			return nil, writeServiceOut{Kept: true, Waiting: waiting}, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "call_service",
		Description: "Sends one JSON POST to a service of the project and returns its answer, to try it out. The service is built and started if it is not running, which can take a minute the first time. A service whose code no person approved is refused: ask the person to read and approve it, and wait. If it fails, read service_log."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in callServiceIn) (*mcp.CallToolResult, callServiceOut, error) {
			ctx = studio.WithActor(ctx, "agent")
			body := in.Body
			if body == nil {
				body = map[string]any{}
			}
			raw, err := sup.Call(ctx, in.Project, in.Service, in.Path, body)
			if err != nil {
				return nil, callServiceOut{}, err
			}
			sup.Called(ctx, in.Project, in.Service, in.Path, len(raw))
			out := callServiceOut{Answer: string(raw)}
			if !json.Valid(raw) {
				out.Answer = fmt.Sprintf("%q", string(raw))
			}
			if len(out.Answer) > maxAnswer {
				out.Answer, out.Truncated = out.Answer[:maxAnswer], true
			}
			return nil, out, nil
		})

	mcp.AddTool(server, &mcp.Tool{Name: "service_log", Annotations: readOnly,
		Description: "The last lines a service and its build wrote, newest last. Read it when a service does not start or a call fails."},
		func(_ context.Context, _ *mcp.CallToolRequest, in serviceLogIn) (*mcp.CallToolResult, serviceLogOut, error) {
			if _, err := sup.List(in.Project); err != nil {
				return nil, serviceLogOut{}, err
			}
			lines := sup.Log(in.Project, in.Service)
			if lines == nil {
				lines = []string{}
			}
			return nil, serviceLogOut{Lines: lines}, nil
		})
}
