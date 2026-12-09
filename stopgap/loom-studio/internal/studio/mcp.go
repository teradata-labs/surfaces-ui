package studio

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// A connection of kind mcp is a server that speaks the Model Context Protocol: a set of tools somebody else
// wrote, such as a database's own. Studio is its client. The server is reached over HTTP at an address, or
// started as a program on this machine and spoken to over its standard input and output. What its tools do
// is the server's business: a tool the server marks as only reading can be called by the agent; any other is
// called only from a workflow step, where a person sees the tool and its arguments and approves.

// The limits of a connection to an MCP server.
const (
	MaxMCPArgs   = 20
	MaxMCPEnv    = 20
	MaxMCPAnswer = 16 << 20
	// MCPTimeout is how long one call may take.
	MCPTimeout = 5 * time.Minute
)

// kept from a program Studio starts: variables that would hand it Studio's own secrets or change how it is run.
var reservedMCPEnv = regexp.MustCompile(`^(PATH|HOME|LOOM_.*|LD_.*|DYLD_.*)$`)

// MCPTool is one tool of a connected server, as the server describes it.
type MCPTool struct {
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	// ReadOnly is true when the server says the tool changes nothing. It is the server's word.
	ReadOnly bool `json:"readOnly"`
	// Input is the JSON Schema of the tool's arguments.
	Input any `json:"input,omitempty"`
}

// checkMCP says what is wrong with an MCP connection as written, without reaching it.
func (r *Runtime) checkMCP(c Connection) error {
	if !connectionName.MatchString(c.Name) {
		return fmt.Errorf("%q is not a name: use letters, digits and underscores", c.Name)
	}
	if c.Write {
		return errors.New("an MCP connection has no write setting: a tool that is not marked as only reading is called from a workflow step, where a person approves it")
	}
	if (c.URL == "") == (c.Command == "") {
		return errors.New("give the server's address, or the program that starts it, and not both")
	}
	if c.Secret != "" {
		if !connectionName.MatchString(c.Secret) {
			return errors.New("give `secret`: the name of the environment variable that holds the server's key, not the key")
		}
		if r.getenv(c.Secret) == "" {
			return fmt.Errorf("the environment variable %s is not set where Studio runs. Set it and start Studio again", c.Secret)
		}
	}
	if c.URL != "" {
		u, err := url.Parse(c.URL)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
			return errors.New("give the server's address as https://host/path, with no user name, password or query in it")
		}
		if c.Header != "" && !headerName.MatchString(c.Header) {
			return fmt.Errorf("%q is not a header name", c.Header)
		}
		if len(c.Args) > 0 || len(c.Env) > 0 {
			return errors.New("arguments and environment variables are for a server started as a program, not one reached at an address")
		}
		return nil
	}
	if strings.ContainsAny(c.Command, "\n\r\x00") || strings.TrimSpace(c.Command) != c.Command {
		return errors.New("the program is one name or path, with its arguments given apart")
	}
	if c.Header != "" || c.Secret != "" {
		return errors.New("a server started as a program is given its secrets as environment variables: name them in env")
	}
	if len(c.Args) > MaxMCPArgs || len(c.Env) > MaxMCPEnv {
		return fmt.Errorf("at most %d arguments and %d environment variables", MaxMCPArgs, MaxMCPEnv)
	}
	for _, arg := range c.Args {
		if strings.ContainsAny(arg, "\n\r\x00") || len(arg) > 500 {
			return errors.New("an argument is one short line")
		}
	}
	for _, name := range c.Env {
		if !connectionName.MatchString(name) || reservedMCPEnv.MatchString(name) {
			return fmt.Errorf("%q cannot be given to the server: name an environment variable of its own, never a value", name)
		}
	}
	if _, err := exec.LookPath(c.Command); err != nil {
		return fmt.Errorf("the program %s is not on this machine", c.Command)
	}
	return nil
}

// keyed adds a connection's key to every request and nothing else.
type keyed struct {
	next   http.RoundTripper
	header string
	key    func() string
}

func (k keyed) RoundTrip(req *http.Request) (*http.Response, error) {
	req = req.Clone(req.Context())
	if key := k.key(); key != "" {
		if k.header == "" {
			req.Header.Set("Authorization", "Bearer "+key)
		} else {
			req.Header.Set(k.header, key)
		}
	}
	return k.next.RoundTrip(req)
}

type mcpSession struct {
	session *mcp.ClientSession
	// made is the connection the session was opened for, to tell when it changed.
	made string
}

func mcpKey(id, name string) string { return id + "/" + name }

// mcpOpen returns a session with a connection's server, opening one when there is none.
func (r *Runtime) mcpOpen(ctx context.Context, id string, c Connection) (*mcp.ClientSession, error) {
	if c.Kind != "mcp" {
		return nil, fmt.Errorf("%s is not an MCP server", c.Name)
	}
	made, _ := json.Marshal(c)
	r.mu.Lock()
	have := r.mcp[mcpKey(id, c.Name)]
	r.mu.Unlock()
	if have != nil && have.made == string(made) {
		return have.session, nil
	}
	var transport mcp.Transport
	if c.URL != "" {
		base, _ := url.Parse(c.URL)
		next := r.HTTP
		if next == nil {
			next = http.DefaultTransport
		}
		secret := c.Secret
		client := &http.Client{Transport: keyed{next: next, header: c.Header, key: func() string {
			if secret == "" {
				return ""
			}
			return r.getenv(secret)
		}}, CheckRedirect: func(next *http.Request, _ []*http.Request) error {
			// The key goes to the server's own host and nowhere else.
			if next.URL.Host != base.Host || next.URL.Scheme != base.Scheme {
				return errors.New("the server sent the request on to another address")
			}
			return nil
		}}
		transport = &mcp.StreamableClientTransport{Endpoint: c.URL, HTTPClient: client, DisableStandaloneSSE: true}
	} else {
		dir, err := r.Store.Dir(id)
		if err != nil {
			return nil, err
		}
		cmd := exec.Command(c.Command, c.Args...)
		cmd.Dir = dir
		// Where programs are, and the variables the connection names. Nothing else of Studio's environment.
		for _, name := range []string{"PATH", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "SSL_CERT_FILE", "SSL_CERT_DIR", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy", "LOCALAPPDATA", "APPDATA"} {
			if v, ok := os.LookupEnv(name); ok {
				cmd.Env = append(cmd.Env, name+"="+v)
			}
		}
		for _, name := range c.Env {
			if v := r.getenv(name); v != "" {
				cmd.Env = append(cmd.Env, name+"="+v)
			}
		}
		transport = &mcp.CommandTransport{Command: cmd}
	}
	opening, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	// The session outlives the call that opened it, so it is not tied to that call's context.
	session, err := mcp.NewClient(&mcp.Implementation{Name: "loom-studio", Version: "1"}, nil).Connect(context.WithoutCancel(opening), transport, nil)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		// The error's text can carry the address or what a program printed; say only what happened.
		if c.URL != "" {
			return nil, fmt.Errorf("the MCP server %s did not answer at its address, or refused the key", c.Name)
		}
		return nil, fmt.Errorf("the MCP server %s did not start: check the program, its arguments and the environment variables it needs", c.Name)
	}
	r.mu.Lock()
	if old := r.mcp[mcpKey(id, c.Name)]; old != nil {
		go old.session.Close()
	}
	if r.mcp == nil {
		r.mcp = map[string]*mcpSession{}
	}
	r.mcp[mcpKey(id, c.Name)] = &mcpSession{session: session, made: string(made)}
	r.mu.Unlock()
	return session, nil
}

// mcpDrop closes the session with a connection's server, if there is one.
func (r *Runtime) mcpDrop(id, name string) {
	r.mu.Lock()
	have := r.mcp[mcpKey(id, name)]
	delete(r.mcp, mcpKey(id, name))
	r.mu.Unlock()
	if have != nil {
		_ = have.session.Close()
	}
}

func (r *Runtime) mcpCloseAll() {
	r.mu.Lock()
	all := r.mcp
	r.mcp = nil
	r.mu.Unlock()
	for _, s := range all {
		_ = s.session.Close()
	}
}

func (r *Runtime) mcpConnection(id, name string) (*Connection, error) {
	c, err := r.Connection(id, name)
	if err != nil {
		return nil, err
	}
	if c.Kind != "mcp" {
		return nil, fmt.Errorf("%s is not an MCP server", name)
	}
	return c, nil
}

// MCPTools lists the tools of a connected server.
func (r *Runtime) MCPTools(ctx context.Context, id, name string) ([]MCPTool, error) {
	c, err := r.mcpConnection(id, name)
	if err != nil {
		return nil, err
	}
	return r.mcpTools(ctx, id, *c)
}

func (r *Runtime) mcpTools(ctx context.Context, id string, c Connection) ([]MCPTool, error) {
	session, err := r.mcpOpen(ctx, id, c)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	var out []MCPTool
	for tool, err := range session.Tools(ctx, nil) {
		if err != nil {
			r.mcpDrop(id, c.Name)
			return nil, fmt.Errorf("the MCP server %s did not list its tools", c.Name)
		}
		t := MCPTool{Name: tool.Name, Description: tool.Description, Input: tool.InputSchema}
		t.ReadOnly = tool.Annotations != nil && tool.Annotations.ReadOnlyHint
		out = append(out, t)
		if len(out) > 500 {
			break
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

// MCPAnswer is what a tool answered.
type MCPAnswer struct {
	// Text is the text the tool answered, its parts one after another.
	Text string
	// Structured is the answer as data, when the server gave one.
	Structured any
}

// ErrMCPNotReadOnly is returned when a tool that may change something is called where only reading is allowed.
var ErrMCPNotReadOnly = errors.New("the server does not mark this tool as only reading, so it is called from a workflow step, where a person sees the arguments and approves")

// MCPCall calls one tool of a connected server. With readOnly, a tool the server does not mark as only
// reading is refused. The audit trail records which tool was called and how much it answered, never the
// arguments or the answer.
func (r *Runtime) MCPCall(ctx context.Context, id, name, tool string, args map[string]any, readOnly bool) (*MCPAnswer, error) {
	c, err := r.mcpConnection(id, name)
	if err != nil {
		return nil, err
	}
	tools, err := r.mcpTools(ctx, id, *c)
	if err != nil {
		return nil, err
	}
	var found *MCPTool
	for i := range tools {
		if tools[i].Name == tool {
			found = &tools[i]
		}
	}
	if found == nil {
		return nil, fmt.Errorf("the MCP server %s has no tool named %q", name, tool)
	}
	if readOnly && !found.ReadOnly {
		return nil, fmt.Errorf("%s of %s: %w", tool, name, ErrMCPNotReadOnly)
	}
	session, err := r.mcpOpen(ctx, id, *c)
	if err != nil {
		return nil, err
	}
	if args == nil {
		args = map[string]any{}
	}
	ctx, cancel := context.WithTimeout(ctx, MCPTimeout)
	defer cancel()
	res, err := session.CallTool(ctx, &mcp.CallToolParams{Name: tool, Arguments: args})
	if err != nil {
		if ctx.Err() != nil {
			return nil, fmt.Errorf("the tool %s of %s did not answer in time", tool, name)
		}
		r.mcpDrop(id, name)
		return nil, fmt.Errorf("the tool %s of %s could not be called; the server may have stopped", tool, name)
	}
	var text strings.Builder
	for _, part := range res.Content {
		if t, ok := part.(*mcp.TextContent); ok {
			if text.Len() > 0 {
				text.WriteByte('\n')
			}
			text.WriteString(t.Text)
		}
		if text.Len() > MaxMCPAnswer {
			return nil, fmt.Errorf("the answer of the tool %s is larger than %d MB; ask it for less at a time", tool, MaxMCPAnswer>>20)
		}
	}
	if res.IsError {
		words := strings.Join(strings.Fields(text.String()), " ")
		if len(words) > 300 {
			words = words[:300]
		}
		r.Audit(ctx, id, "mcp.failed", name, fmt.Sprintf("The tool %s answered with an error", tool), "")
		return nil, fmt.Errorf("the tool %s of %s answered with an error: %s", tool, name, words)
	}
	r.Audit(ctx, id, "mcp.called", name, fmt.Sprintf("Called the tool %s; it answered %d characters", tool, text.Len()), "")
	return &MCPAnswer{Text: text.String(), Structured: res.StructuredContent}, nil
}

// Rows finds the rows in a tool's answer: the data it gave, or its text read as JSON, then the field rowsAt
// names (a.b.c) when the rows are not the whole of it.
func (a *MCPAnswer) Rows(rowsAt string) ([]map[string]any, error) {
	var answer any
	if a.Structured != nil {
		raw, err := json.Marshal(a.Structured)
		if err != nil {
			return nil, errors.New("the tool's answer could not be read as data")
		}
		_ = json.Unmarshal(raw, &answer)
	} else if err := json.Unmarshal([]byte(a.Text), &answer); err != nil {
		return nil, errors.New("the tool did not answer in JSON, so it has no rows to load")
	}
	if rowsAt != "" {
		for _, field := range strings.Split(rowsAt, ".") {
			object, ok := answer.(map[string]any)
			if !ok || object[field] == nil {
				return nil, fmt.Errorf("the tool's answer has no %q", rowsAt)
			}
			answer = object[field]
		}
	}
	list, ok := answer.([]any)
	if !ok {
		return nil, errors.New("the tool's answer is not a list of rows; say where the rows are in it")
	}
	rows := make([]map[string]any, 0, len(list))
	for _, item := range list {
		row, ok := item.(map[string]any)
		if !ok {
			return nil, errors.New("the rows of the tool's answer are not objects with fields")
		}
		rows = append(rows, row)
	}
	return rows, nil
}
