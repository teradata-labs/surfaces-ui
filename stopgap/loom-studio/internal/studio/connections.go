package studio

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/teradata-labs/loom-studio/internal/teradata"
)

// ConnectionsFile lists the databases a project is connected to. It holds
// names, kinds and where each is found, never a connection string: a file
// is named inside the project, a server by the environment variable that
// holds how to reach it.
const ConnectionsFile = "connections.json"

// Connection is another database beside a project's own.
type Connection struct {
	// Name is what it is called in SQL: name.schema.table.
	Name string `json:"name"`
	// Kind is duckdb, sqlite, postgres or mysql for a database attached to the project's own, teradata for a
	// Teradata system the work is sent to, or api for an HTTP API that answers in JSON.
	Kind string `json:"kind"`
	// URL is an API's address, e.g. https://api.example.com/v2, or Teradata Query Service's, e.g.
	// https://vantage.example.com:1443. It holds no secret.
	URL string `json:"url,omitempty"`
	// System is a Teradata system's name in Query Service.
	System string `json:"system,omitempty"`
	// User is the Teradata user. Empty when the secret is a JWT.
	User string `json:"user,omitempty"`
	// Database is the default database of a Teradata connection.
	Database string `json:"database,omitempty"`
	// Header is the header an API reads its key from; Authorization, with Bearer before the key, when empty.
	Header string `json:"header,omitempty"`
	// File is a file name in the project's imports folder, for duckdb and sqlite.
	File string `json:"file,omitempty"`
	// Secret is the NAME of the environment variable that holds the connection string, for postgres and mysql,
	// an API's key, or a Teradata user's password (a JWT when there is no user). An API that needs no key has none.
	Secret string `json:"secret,omitempty"`
	// Write says the project may change it. Without it the database is only read.
	Write bool `json:"write,omitempty"`
	// Command is the program that starts an MCP server on this machine, Args its arguments, and Env the NAMES
	// of the environment variables it is given. A server reached at an address has a URL and none of these.
	Command string   `json:"command,omitempty"`
	Args    []string `json:"args,omitempty"`
	Env     []string `json:"env,omitempty"`
	// Problem says why it is not attached now; empty when it is. Not kept in the file.
	Problem string `json:"problem,omitempty"`
}

var connectionName = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,62}$`)

func (c Connection) from() string {
	if c.Kind == "api" {
		return c.URL
	}
	if c.Kind == "teradata" {
		return "the system " + c.System + " at " + c.URL
	}
	if c.Kind == "webhook" {
		return "the address in " + c.Secret
	}
	if c.Kind == "mcp" {
		if c.Command != "" {
			return "the program " + c.Command
		}
		return c.URL
	}
	if c.Secret != "" {
		return "the connection in " + c.Secret
	}
	return c.File
}

func (r *Runtime) getenv(name string) string {
	if r.Getenv != nil {
		return r.Getenv(name)
	}
	return os.Getenv(name)
}

// target resolves where a connection is, without ever returning it in an error.
func (r *Runtime) target(id string, c Connection) (string, error) {
	if !connectionName.MatchString(c.Name) {
		return "", fmt.Errorf("%q is not a name: use letters, digits and underscores", c.Name)
	}
	switch c.Kind {
	case "duckdb", "sqlite":
		return r.Store.ImportPath(id, c.File)
	case "postgres", "mysql":
		if !connectionName.MatchString(c.Secret) {
			return "", errors.New("give `secret`: the name of the environment variable that holds the connection string, not the string")
		}
		target := r.getenv(c.Secret)
		if target == "" {
			return "", fmt.Errorf("the environment variable %s is not set where Studio runs. Set it and start Studio again", c.Secret)
		}
		return target, nil
	}
	return "", fmt.Errorf("%q is not a kind of database this can connect: duckdb, sqlite, postgres or mysql", c.Kind)
}

func (r *Runtime) attach(ctx context.Context, id string, db Database, c Connection) error {
	if c.Kind == "api" {
		return r.checkAPI(c) // nothing is attached; it is reached when a step fetches from it
	}
	if c.Kind == "webhook" {
		_, err := r.webhookURL(c)
		return err
	}
	if c.Kind == "mcp" {
		if err := r.checkMCP(c); err != nil {
			return err
		}
		// Listing its tools once shows it can be reached and speaks the protocol.
		if _, err := r.mcpTools(ctx, id, c); err != nil {
			r.mcpDrop(id, c.Name)
			return err
		}
		return nil
	}
	if c.Kind == "teradata" {
		// Nothing is attached either: the work is sent to Teradata and stays there. Signing in once shows it can be reached.
		client, err := r.Teradata(&c)
		if err != nil {
			return err
		}
		session, err := client.Open(ctx)
		if err != nil {
			return err
		}
		session.Close(ctx)
		return nil
	}
	target, err := r.target(id, c)
	if err != nil {
		return err
	}
	if err := db.Attach(ctx, c.Name, c.Kind, target, !c.Write); err != nil {
		if c.Secret != "" {
			// An engine's message can repeat the connection string; never pass it on.
			return fmt.Errorf("the %s database named by %s could not be reached. Check that it is running and that the connection string is right", c.Kind, c.Secret)
		}
		return err
	}
	return nil
}

func readConnections(dir string) ([]Connection, error) {
	raw, err := os.ReadFile(filepath.Join(dir, ConnectionsFile))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var list []Connection
	if err := json.Unmarshal(raw, &list); err != nil {
		return nil, fmt.Errorf("%s cannot be read: %w", ConnectionsFile, err)
	}
	return list, nil
}

func writeConnections(dir string, list []Connection) error {
	kept := make([]Connection, len(list))
	for i, c := range list {
		c.Problem = ""
		kept[i] = c
	}
	sort.Slice(kept, func(i, j int) bool { return kept[i].Name < kept[j].Name })
	raw, err := json.MarshalIndent(kept, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, ConnectionsFile), append(raw, '\n'), 0o644)
}

// reconnect attaches a project's kept connections to a database just opened.
// One that cannot be attached is remembered with the reason, and the
// project still opens: its own data is there whatever a server elsewhere does.
func (r *Runtime) reconnect(ctx context.Context, id, dir string, p *Open) {
	list, err := readConnections(dir)
	if err != nil {
		p.problems = map[string]string{"": err.Error()}
		return
	}
	p.problems = map[string]string{}
	for _, c := range list {
		if c.Kind == "mcp" {
			// An MCP server is reached when it is first used, not each time the project is opened.
			if err := r.checkMCP(c); err != nil {
				p.problems[c.Name] = err.Error()
			}
			continue
		}
		if err := r.attach(ctx, id, p.DB, c); err != nil {
			p.problems[c.Name] = err.Error()
		}
	}
}

// Connections lists a project's connections, each with why it is not attached when it is not.
func (r *Runtime) Connections(id string) ([]Connection, error) {
	p, err := r.Project(id)
	if err != nil {
		return nil, err
	}
	dir, _ := r.Store.Dir(id)
	list, err := readConnections(dir)
	if err != nil {
		return nil, err
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := range list {
		list[i].Problem = p.problems[list[i].Name]
	}
	return list, nil
}

// Connection returns one of a project's connections.
func (r *Runtime) Connection(id, name string) (*Connection, error) {
	list, err := r.Connections(id)
	if err != nil {
		return nil, err
	}
	for _, c := range list {
		if c.Name == name {
			return &c, nil
		}
	}
	return nil, fmt.Errorf("this project has no connection named %q", name)
}

// SecretSet reports whether the environment variable a connection names holds anything in this process.
func (r *Runtime) SecretSet(c Connection) bool { return c.Secret != "" && r.getenv(c.Secret) != "" }

// Connect attaches a database to a project and keeps the connection, so it is there the next time the project is opened.
func (r *Runtime) Connect(ctx context.Context, id string, c Connection) (string, error) {
	p, err := r.Project(id)
	if err != nil {
		return "", err
	}
	dir, _ := r.Store.Dir(id)
	list, err := readConnections(dir)
	if err != nil {
		return "", err
	}
	for _, have := range list {
		if have.Name == c.Name {
			return "", fmt.Errorf("this project already has a connection named %q. Remove it first, or use another name", c.Name)
		}
	}
	// A program on this machine runs as the person who started Studio. Only a person adds one.
	if who := Actor(ctx); c.Kind == "mcp" && c.Command != "" && (who == "agent" || who == "Studio") {
		return "", errors.New("an MCP server that is started as a program on this machine is added by a person, in Studio under Data. Ask them to add it, and say which program and arguments")
	}
	if err := r.attach(ctx, id, p.DB, c); err != nil {
		return "", err
	}
	c.Problem = ""
	if err := writeConnections(dir, append(list, c)); err != nil {
		return "", err
	}
	how := "to read"
	if c.Write {
		how = "to read and write"
	}
	summary := fmt.Sprintf("connected the %s database %s from %s, %s", c.Kind, c.Name, c.from(), how)
	if c.Kind == "api" {
		summary = fmt.Sprintf("connected the API %s at %s, to read", c.Name, c.URL)
	}
	if c.Kind == "webhook" {
		summary = fmt.Sprintf("connected the webhook %s, to send messages to", c.Name)
	}
	if c.Kind == "teradata" {
		summary = fmt.Sprintf("connected Teradata as %s (%s), %s", c.Name, c.from(), how)
	}
	if c.Kind == "mcp" {
		summary = fmt.Sprintf("connected the MCP server %s (%s)", c.Name, c.from())
	}
	r.Audit(ctx, id, "connection.added", c.Name, summary, "")
	r.DataChanged(p, summary)
	return summary, nil
}

// Disconnect detaches a database from a project and forgets the connection.
func (r *Runtime) Disconnect(ctx context.Context, id, name string) (string, error) {
	p, err := r.Project(id)
	if err != nil {
		return "", err
	}
	dir, _ := r.Store.Dir(id)
	list, err := readConnections(dir)
	if err != nil {
		return "", err
	}
	var rest []Connection
	for _, c := range list {
		if c.Name != name {
			rest = append(rest, c)
		}
	}
	if len(rest) == len(list) {
		return "", fmt.Errorf("this project has no connection named %q", name)
	}
	r.mu.Lock()
	_, broken := p.problems[name]
	delete(p.problems, name)
	r.mu.Unlock()
	api := false
	for _, c := range list {
		api = api || (c.Name == name && (c.Kind == "api" || c.Kind == "teradata" || c.Kind == "webhook" || c.Kind == "mcp"))
	}
	if !broken && !api {
		if err := p.DB.Detach(ctx, name); err != nil {
			return "", err
		}
	}
	r.mcpDrop(id, name)
	if err := writeConnections(dir, rest); err != nil {
		return "", err
	}
	summary := "removed the connection " + name
	r.Audit(ctx, id, "connection.removed", name, summary, "")
	r.DataChanged(p, summary)
	return summary, nil
}

// Teradata returns a client for a Teradata connection. The password or JWT
// is read from the environment each time it is needed and kept nowhere.
func (r *Runtime) Teradata(c *Connection) (*teradata.Client, error) {
	if c.Kind != "teradata" {
		return nil, fmt.Errorf("%s is not a Teradata connection", c.Name)
	}
	if !connectionName.MatchString(c.Name) {
		return nil, fmt.Errorf("%q is not a name: use letters, digits and underscores", c.Name)
	}
	if !connectionName.MatchString(c.Secret) {
		return nil, errors.New("give `secret`: the name of the environment variable that holds the Teradata password (or a JWT, when no user is given), not the password")
	}
	if r.getenv(c.Secret) == "" {
		return nil, fmt.Errorf("the environment variable %s is not set where Studio runs. Set it and start Studio again", c.Secret)
	}
	secret := c.Secret
	return teradata.New(teradata.Config{BaseURL: c.URL, System: c.System, User: c.User, Database: c.Database, Secret: func() string { return r.getenv(secret) }, HTTP: r.HTTP})
}

// webhookURL resolves where a webhook connection sends to. The address is
// itself a secret (it lets anyone post to the channel), so it is held in an
// environment variable and never returned in an error.
func (r *Runtime) webhookURL(c Connection) (string, error) {
	if !connectionName.MatchString(c.Name) {
		return "", fmt.Errorf("%q is not a name: use letters, digits and underscores", c.Name)
	}
	if !connectionName.MatchString(c.Secret) {
		return "", errors.New("give `secret`: the name of the environment variable that holds the webhook's address, not the address")
	}
	target := r.getenv(c.Secret)
	if target == "" {
		return "", fmt.Errorf("the environment variable %s is not set where Studio runs. Set it and start Studio again", c.Secret)
	}
	u, err := url.Parse(target)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		if err == nil && u.Scheme == "http" && (u.Hostname() == "127.0.0.1" || u.Hostname() == "localhost") {
			return target, nil // a service on this computer
		}
		return "", fmt.Errorf("the address in %s is not an https address", c.Secret)
	}
	return target, nil
}

// MaxMessage is the longest message sent to a webhook.
const MaxMessage = 1000

// Notify sends a short message to a webhook connection as {"text": "..."},
// which Slack, Teams and most others read.
func (r *Runtime) Notify(ctx context.Context, id, connection, message string) error {
	c, err := r.Connection(id, connection)
	if err != nil {
		return err
	}
	if c.Kind != "webhook" {
		return fmt.Errorf("%s is not a webhook connection", c.Name)
	}
	target, err := r.webhookURL(*c)
	if err != nil {
		return err
	}
	message = strings.TrimSpace(message)
	if message == "" {
		return errors.New("there is no message to send")
	}
	if len(message) > MaxMessage {
		message = message[:MaxMessage]
	}
	body, err := json.Marshal(map[string]string{"text": message})
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, target, strings.NewReader(string(body)))
	if err != nil {
		return fmt.Errorf("the webhook %s could not be called", c.Name)
	}
	req.Header.Set("Content-Type", "application/json")
	client := &http.Client{Transport: r.HTTP, CheckRedirect: func(*http.Request, []*http.Request) error {
		return errors.New("the webhook sent the message on to another address")
	}}
	res, err := client.Do(req)
	if err != nil {
		// The error's own text holds the address.
		return fmt.Errorf("the webhook %s did not answer", c.Name)
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 1<<16))
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("the webhook %s answered %s", c.Name, res.Status)
	}
	return nil
}

var headerName = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9-]{0,62}$`)

// checkAPI says what is wrong with an API connection as written, without calling it.
func (r *Runtime) checkAPI(c Connection) error {
	if !connectionName.MatchString(c.Name) {
		return fmt.Errorf("%q is not a name: use letters, digits and underscores", c.Name)
	}
	u, err := url.Parse(c.URL)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return errors.New("give the API's address as https://host/path, with no user name, password or query in it")
	}
	if c.Write {
		return errors.New("an API connection is only read from")
	}
	if c.Header != "" && !headerName.MatchString(c.Header) {
		return fmt.Errorf("%q is not a header name", c.Header)
	}
	if c.Secret != "" {
		if !connectionName.MatchString(c.Secret) {
			return errors.New("give `secret`: the name of the environment variable that holds the API's key, not the key")
		}
		if r.getenv(c.Secret) == "" {
			return fmt.Errorf("the environment variable %s is not set where Studio runs. Set it and start Studio again", c.Secret)
		}
	}
	return nil
}

// MaxFetchBytes is the most of an API's answer a fetch reads.
const MaxFetchBytes = 64 << 20

// Fetch makes one GET to a path under an API connection's address and
// writes the rows of its JSON answer to a file in the project, whose path
// it returns for the caller to load and remove. The connection's key is
// added here and goes nowhere but the connection's own host: a redirect to
// another host is refused. rowsAt names where the rows are when the answer
// is not itself a list.
func (r *Runtime) Fetch(ctx context.Context, id string, c *Connection, path, rowsAt string) (string, error) {
	if c.Kind != "api" {
		return "", fmt.Errorf("%s is a database, not an API", c.Name)
	}
	if err := r.checkAPI(*c); err != nil {
		return "", err
	}
	base, _ := url.Parse(c.URL)
	rel, err := url.Parse(path)
	if err != nil || !strings.HasPrefix(path, "/") || strings.HasPrefix(path, "//") || rel.Host != "" || rel.Scheme != "" {
		return "", fmt.Errorf("%q is not a path under %s; it must start with /", path, c.URL)
	}
	target := *base
	target.Path = strings.TrimRight(base.Path, "/") + rel.Path
	target.RawQuery = rel.RawQuery
	if strings.Contains(target.Path, "/../") || strings.HasSuffix(target.Path, "/..") {
		return "", fmt.Errorf("%q is not a path under %s", path, c.URL)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "application/json")
	if c.Secret != "" {
		key := r.getenv(c.Secret)
		if c.Header == "" {
			req.Header.Set("Authorization", "Bearer "+key)
		} else {
			req.Header.Set(c.Header, key)
		}
	}
	client := &http.Client{Timeout: 2 * time.Minute, CheckRedirect: func(next *http.Request, _ []*http.Request) error {
		if next.URL.Host != base.Host || next.URL.Scheme != base.Scheme {
			return errors.New("the API sent the request on to another address")
		}
		return nil
	}}
	if r.HTTP != nil {
		client.Transport = r.HTTP
	}
	res, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		// The error's text can carry the address and a key in a query; say only what happened.
		return "", fmt.Errorf("the API %s did not answer", c.Name)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("the API %s answered %s", c.Name, res.Status)
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, MaxFetchBytes+1))
	if err != nil {
		return "", fmt.Errorf("the answer of the API %s could not be read", c.Name)
	}
	if len(raw) > MaxFetchBytes {
		return "", fmt.Errorf("the answer of the API %s is larger than %d MB; ask it for less at a time", c.Name, MaxFetchBytes>>20)
	}
	var answer any
	if err := json.Unmarshal(raw, &answer); err != nil {
		return "", fmt.Errorf("the API %s did not answer in JSON", c.Name)
	}
	if rowsAt != "" {
		for _, field := range strings.Split(rowsAt, ".") {
			object, ok := answer.(map[string]any)
			if !ok || object[field] == nil {
				return "", fmt.Errorf("the answer of the API %s has no %q", c.Name, rowsAt)
			}
			answer = object[field]
		}
	}
	rows, ok := answer.([]any)
	if !ok {
		return "", fmt.Errorf("the answer of the API %s is not a list of rows; say where the rows are in it", c.Name)
	}
	if len(rows) == 0 {
		return "", fmt.Errorf("the API %s answered with no rows", c.Name)
	}
	for _, row := range rows {
		if _, ok := row.(map[string]any); !ok {
			return "", fmt.Errorf("the rows of the API %s are not objects with fields", c.Name)
		}
	}
	out, err := json.Marshal(rows)
	if err != nil {
		return "", err
	}
	dir, err := r.Store.Dir(id)
	if err != nil {
		return "", err
	}
	file, err := os.CreateTemp(dir, ".fetched-*.json")
	if err != nil {
		return "", err
	}
	defer file.Close()
	if _, err := file.Write(out); err != nil {
		os.Remove(file.Name())
		return "", err
	}
	return file.Name(), nil
}
