package services

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

const (
	// LogLines is how many of a service's last lines are kept.
	LogLines = 200
	// MaxAnswer is the largest answer taken from a service.
	MaxAnswer = 64 << 20
	// how long a build, a start and a call may take
	buildTimeout = 10 * time.Minute
	startTimeout = 30 * time.Second
	// CallTimeout is how long one call to a service may take.
	CallTimeout = 10 * time.Minute
)

// Supervisor builds, starts, stops and calls the services of every project.
type Supervisor struct {
	rt  *studio.Runtime
	now func() time.Time
	// Go and Python are the programs services are built and run with; empty looks them up on the PATH.
	Go, Python string

	mu   sync.Mutex
	live map[string]*process
	logs map[string]*ring
	// starting holds one lock a service, so two callers do not build and start it at once.
	starting sync.Map
}

type process struct {
	cmd    *exec.Cmd
	port   int
	digest string
	done   chan struct{}
	// stopped is set when Studio ended it, so its end is not reported as a failure.
	stopped bool
}

// ring is the last lines a service and its build wrote.
type ring struct {
	mu    sync.Mutex
	lines []string
	fail  string
}

func (r *ring) add(line string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(line) > 2000 {
		line = line[:2000]
	}
	r.lines = append(r.lines, line)
	if len(r.lines) > LogLines {
		r.lines = r.lines[len(r.lines)-LogLines:]
	}
}

func (r *ring) Write(p []byte) (int, error) {
	for _, line := range strings.Split(strings.TrimRight(string(p), "\n"), "\n") {
		r.add(line)
	}
	return len(p), nil
}

// New makes a supervisor over a runtime's projects.
func New(rt *studio.Runtime) *Supervisor {
	return &Supervisor{rt: rt, now: time.Now, live: map[string]*process{}, logs: map[string]*ring{}}
}

func key(id, name string) string { return id + "/" + name }

func (s *Supervisor) log(id, name string) *ring {
	s.mu.Lock()
	defer s.mu.Unlock()
	r := s.logs[key(id, name)]
	if r == nil {
		r = &ring{}
		s.logs[key(id, name)] = r
	}
	return r
}

// Log is the last lines a service and its build wrote.
func (s *Supervisor) Log(id, name string) []string {
	r := s.log(id, name)
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string{}, r.lines...)
}

// State is a service as the window shows it.
func (s *Supervisor) State(id string, info *Info) *studiov1.Service {
	out := &studiov1.Service{Name: info.Name, Language: info.Language, Description: info.Description, Path: "/p/" + id + "/services/" + info.Name + "/",
		Env: info.Env, Digest: info.Digest, Approved: info.Approved}
	for _, f := range info.Files {
		out.Files = append(out.Files, &studiov1.ServiceFile{Path: f.Path, Text: f.Text})
	}
	if info.Approved {
		out.ApprovedBy, out.ApprovedAt = info.Approval.By, info.Approval.At
	}
	s.mu.Lock()
	p := s.live[key(id, info.Name)]
	s.mu.Unlock()
	out.Running = p != nil
	r := s.log(id, info.Name)
	r.mu.Lock()
	out.Error = r.fail
	r.mu.Unlock()
	return out
}

// List returns a project's services as they stand.
func (s *Supervisor) List(id string) ([]*studiov1.Service, error) {
	dir, err := s.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	list, err := List(dir)
	if err != nil {
		return nil, err
	}
	out := make([]*studiov1.Service, len(list))
	for i, info := range list {
		out[i] = s.State(id, info)
	}
	return out, nil
}

func (s *Supervisor) changed(id, name string) {
	dir, err := s.rt.Store.Dir(id)
	if err != nil {
		return
	}
	info, err := Read(dir, name)
	if err != nil {
		return
	}
	if p, err := s.rt.Project(id); err == nil {
		p.Hub.Publish(&studiov1.WatchResponse{Event: &studiov1.WatchResponse_ServiceChanged{ServiceChanged: &studiov1.ServiceChanged{Service: s.State(id, info)}}})
	}
}

// Write keeps a service an agent or a person wrote. A service that was running is stopped: what runs is
// only ever code a person approved, and this is not that code until they do.
func (s *Supervisor) Write(ctx context.Context, id string, d Definition, files []File) (*Info, error) {
	dir, err := s.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	before, _ := Read(dir, d.Name)
	info, err := Write(dir, d, files)
	if err != nil {
		return nil, err
	}
	if before == nil || before.Digest != info.Digest {
		s.stop(id, d.Name, false)
		summary := fmt.Sprintf("A %s service of %d files; it waits for a person to read and approve it", languageName(d.Language), len(info.Files))
		s.rt.Audit(ctx, id, "service.written", d.Name, summary, info.Digest)
	}
	s.changed(id, d.Name)
	return info, nil
}

func languageName(language string) string {
	if language == "go" {
		return "Go"
	}
	return "Python"
}

// Approve records a person's yes to a service's code as they read it.
func (s *Supervisor) Approve(ctx context.Context, id, name, given string) (*Info, error) {
	dir, err := s.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	by := studio.Actor(ctx)
	if by == "" || by == "agent" || by == "Studio" {
		return nil, errors.New("only a person approves a service's code")
	}
	info, err := Approve(dir, name, given, by, s.now())
	if err != nil {
		return nil, err
	}
	s.rt.Audit(ctx, id, "service.approved", name, "The code was read and approved; it may now be built and run", info.Digest)
	s.changed(id, name)
	return info, nil
}

// minimal is the environment a build or a service gets: where programs are, and nothing of Studio's own.
func minimal() []string {
	var out []string
	for _, name := range []string{"PATH", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "SSL_CERT_FILE", "SSL_CERT_DIR", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy", "LOCALAPPDATA", "APPDATA"} {
		if v, ok := os.LookupEnv(name); ok {
			out = append(out, name+"="+v)
		}
	}
	return out
}

func buildDir(dir string) string { return filepath.Join(dir, StateDir, "build") }

type built struct {
	Digest   string `json:"digest"`
	Platform string `json:"platform"`
}

func platform() string { return runtime.GOOS + "/" + runtime.GOARCH }

func exeName(target string) string {
	if strings.HasPrefix(target, "windows/") {
		return "service.exe"
	}
	return "service"
}

// Program is where a Go service's program for a kind of machine is kept.
func Program(dir, target string) string {
	return filepath.Join(buildDir(dir), strings.Replace(target, "/", "-", 1), exeName(target))
}

func (s *Supervisor) tool(name, given string) (string, error) {
	if given != "" {
		return given, nil
	}
	path, err := exec.LookPath(name)
	if err != nil {
		return "", fmt.Errorf("%s is not installed on this machine, and this service needs it", name)
	}
	return path, nil
}

func (s *Supervisor) run(ctx context.Context, out io.Writer, dir string, env []string, name string, args ...string) error {
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Dir, cmd.Env, cmd.Stdout, cmd.Stderr = dir, env, out, out
	ownGroup(cmd)
	cmd.Cancel = func() error { kill(cmd); return nil }
	return cmd.Run()
}

// copySource copies a service's code into a folder of its own to be built in, so a build changes no file a person approved.
func copySource(info *Info, into string) error {
	if err := os.RemoveAll(into); err != nil {
		return err
	}
	for _, f := range info.Files {
		path := filepath.Join(into, filepath.FromSlash(f.Path))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(path, []byte(f.Text), 0o644); err != nil {
			return err
		}
	}
	return nil
}

// BuildGo builds a Go service's program for a kind of machine. It needs no C compiler, so any kind can be built here.
func (s *Supervisor) BuildGo(ctx context.Context, out io.Writer, dir string, info *Info, target string) error {
	goBin, err := s.tool("go", s.Go)
	if err != nil {
		return err
	}
	src := filepath.Join(buildDir(dir), "src")
	if err := copySource(info, src); err != nil {
		return err
	}
	program := Program(dir, target)
	if err := os.MkdirAll(filepath.Dir(program), 0o755); err != nil {
		return err
	}
	goos, goarch, _ := strings.Cut(target, "/")
	env := append(minimal(), "CGO_ENABLED=0", "GOFLAGS=-mod=mod", "GOOS="+goos, "GOARCH="+goarch)
	fmt.Fprintf(out, "building for %s", target)
	if err := s.run(ctx, out, src, env, goBin, "build", "-trimpath", "-o", program, "."); err != nil {
		os.Remove(program)
		return errors.New("the Go code did not build; the reason is in the service's log")
	}
	raw, _ := json.Marshal(built{Digest: info.Digest, Platform: target})
	return os.WriteFile(program+".json", raw, 0o644)
}

func venvPython(dir string) string {
	if runtime.GOOS == "windows" {
		return filepath.Join(buildDir(dir), "venv", "Scripts", "python.exe")
	}
	return filepath.Join(buildDir(dir), "venv", "bin", "python")
}

func isBuilt(marker, digest, target string) bool {
	raw, err := os.ReadFile(marker)
	if err != nil {
		return false
	}
	var b built
	return json.Unmarshal(raw, &b) == nil && b.Digest == digest && b.Platform == target
}

// build makes what a service runs from, unless it was already made from this very code.
func (s *Supervisor) build(ctx context.Context, out io.Writer, dir string, info *Info) error {
	ctx, cancel := context.WithTimeout(ctx, buildTimeout)
	defer cancel()
	if info.Language == "go" {
		program := Program(dir, platform())
		if _, err := os.Stat(program); err == nil && isBuilt(program+".json", info.Digest, platform()) {
			return nil
		}
		return s.BuildGo(ctx, out, dir, info, platform())
	}
	marker := filepath.Join(buildDir(dir), "venv.json")
	if _, err := os.Stat(venvPython(dir)); err == nil && isBuilt(marker, info.Digest, platform()) {
		return nil
	}
	python, err := s.tool("python3", s.Python)
	if err != nil {
		if python, err = s.tool("python", s.Python); err != nil {
			return errors.New("Python 3 is not installed on this machine, and this service needs it")
		}
	}
	venv := filepath.Join(buildDir(dir), "venv")
	if err := os.RemoveAll(venv); err != nil {
		return err
	}
	if err := os.MkdirAll(buildDir(dir), 0o755); err != nil {
		return err
	}
	fmt.Fprint(out, "making a Python environment for the service")
	if err := s.run(ctx, out, dir, minimal(), python, "-m", "venv", venv); err != nil {
		return errors.New("a Python environment could not be made; the reason is in the service's log")
	}
	if _, err := os.Stat(filepath.Join(dir, "requirements.txt")); err == nil {
		fmt.Fprint(out, "installing what requirements.txt names")
		if err := s.run(ctx, out, dir, minimal(), venvPython(dir), "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "-r", "requirements.txt"); err != nil {
			return errors.New("the libraries in requirements.txt could not be installed; the reason is in the service's log")
		}
	}
	raw, _ := json.Marshal(built{Digest: info.Digest, Platform: platform()})
	return os.WriteFile(marker, raw, 0o644)
}

func freePort() (int, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port, nil
}

func wants(dir string) string { return filepath.Join(dir, StateDir, "run") }

// Start builds a service when its code changed since it was built, and runs it. Code no person approved is refused.
func (s *Supervisor) Start(ctx context.Context, id, name string) error {
	projectDir, err := s.rt.Store.Dir(id)
	if err != nil {
		return err
	}
	info, err := Read(projectDir, name)
	if err != nil {
		return err
	}
	lock, _ := s.starting.LoadOrStore(key(id, name), &sync.Mutex{})
	lock.(*sync.Mutex).Lock()
	defer lock.(*sync.Mutex).Unlock()
	if !info.Approved {
		return fmt.Errorf("the service %s waits for a person to read its code and approve it, in Studio under Services. Nothing of it runs until then", name)
	}
	s.mu.Lock()
	if p := s.live[key(id, name)]; p != nil && p.digest == info.Digest {
		s.mu.Unlock()
		return nil
	}
	s.mu.Unlock()
	s.stop(id, name, false)

	dir, _ := Dir(projectDir, name)
	log := s.log(id, name)
	fail := func(err error) error {
		log.mu.Lock()
		log.fail = err.Error()
		log.mu.Unlock()
		log.add(err.Error())
		s.changed(id, name)
		return err
	}
	log.mu.Lock()
	log.fail = ""
	log.mu.Unlock()
	if err := s.build(ctx, log, dir, info); err != nil {
		return fail(err)
	}
	port, err := freePort()
	if err != nil {
		return fail(err)
	}
	data := filepath.Join(dir, StateDir, "data")
	if err := os.MkdirAll(data, 0o755); err != nil {
		return fail(err)
	}
	env := append(minimal(), "PORT="+strconv.Itoa(port), "DATA_DIR="+data, "PYTHONUNBUFFERED=1", "PYTHONDONTWRITEBYTECODE=1")
	for _, name := range info.Env {
		if v, ok := os.LookupEnv(name); ok {
			env = append(env, name+"="+v)
		} else {
			log.add("the environment variable " + name + " is not set where Studio runs")
		}
	}
	var cmd *exec.Cmd
	if info.Language == "go" {
		// A program that came inside a handed-over project was written out as a plain file.
		_ = os.Chmod(Program(dir, platform()), 0o755)
		cmd = exec.Command(Program(dir, platform()))
	} else {
		cmd = exec.Command(venvPython(dir), "main.py")
	}
	cmd.Dir, cmd.Env = dir, env
	ownGroup(cmd)
	pipe, err := cmd.StdoutPipe()
	if err != nil {
		return fail(err)
	}
	cmd.Stderr = cmd.Stdout
	if err := cmd.Start(); err != nil {
		return fail(fmt.Errorf("the service could not be started: %w", err))
	}
	p := &process{cmd: cmd, port: port, digest: info.Digest, done: make(chan struct{})}
	go func() {
		scan := bufio.NewScanner(pipe)
		scan.Buffer(make([]byte, 0, 64*1024), 1024*1024)
		for scan.Scan() {
			log.add(scan.Text())
		}
		err := cmd.Wait()
		s.mu.Lock()
		if s.live[key(id, name)] == p {
			delete(s.live, key(id, name))
		}
		stopped := p.stopped
		s.mu.Unlock()
		if !stopped {
			log.mu.Lock()
			log.fail = fmt.Sprintf("it stopped by itself (%v)", err)
			log.mu.Unlock()
		}
		close(p.done)
		s.changed(id, name)
	}()

	// It is running once it answers GET /health.
	deadline := time.Now().Add(startTimeout)
	client := &http.Client{Timeout: 2 * time.Second}
	for {
		select {
		case <-p.done:
			return fail(errors.New("the service stopped as soon as it started; the reason is in its log"))
		case <-ctx.Done():
			s.end(p)
			return fail(ctx.Err())
		default:
		}
		res, err := client.Get("http://127.0.0.1:" + strconv.Itoa(port) + "/health")
		if err == nil {
			res.Body.Close()
			if res.StatusCode == http.StatusOK {
				break
			}
		}
		if time.Now().After(deadline) {
			s.end(p)
			return fail(fmt.Errorf("the service did not answer GET /health on the port in PORT within %s", startTimeout))
		}
		time.Sleep(150 * time.Millisecond)
	}
	s.mu.Lock()
	s.live[key(id, name)] = p
	s.mu.Unlock()
	_ = os.WriteFile(wants(dir), nil, 0o644)
	s.rt.Audit(ctx, id, "service.started", name, "Running the approved code", info.Digest)
	s.changed(id, name)
	return nil
}

func (s *Supervisor) end(p *process) {
	s.mu.Lock()
	p.stopped = true
	s.mu.Unlock()
	kill(p.cmd)
	select {
	case <-p.done:
	case <-time.After(5 * time.Second):
	}
}

// stop ends a service's process. forget also drops the wish to have it running the next time Studio starts.
func (s *Supervisor) stop(id, name string, forget bool) bool {
	s.mu.Lock()
	p := s.live[key(id, name)]
	delete(s.live, key(id, name))
	s.mu.Unlock()
	if forget {
		if projectDir, err := s.rt.Store.Dir(id); err == nil {
			if dir, err := Dir(projectDir, name); err == nil {
				os.Remove(wants(dir))
			}
		}
	}
	if p == nil {
		return false
	}
	s.end(p)
	return true
}

// Stop ends a service on a person's or an agent's word.
func (s *Supervisor) Stop(ctx context.Context, id, name string) error {
	if _, err := s.rt.Store.Dir(id); err != nil {
		return err
	}
	if s.stop(id, name, true) {
		s.rt.Audit(ctx, id, "service.stopped", name, "Stopped", "")
	}
	log := s.log(id, name)
	log.mu.Lock()
	log.fail = ""
	log.mu.Unlock()
	s.changed(id, name)
	return nil
}

// Resume starts the services that were running when Studio last stopped and are still approved.
func (s *Supervisor) Resume(ctx context.Context) {
	projects, err := s.rt.Store.List()
	if err != nil {
		return
	}
	for _, m := range projects {
		dir, err := s.rt.Store.Dir(m.ID)
		if err != nil {
			continue
		}
		list, _ := List(dir)
		for _, info := range list {
			sdir, _ := Dir(dir, info.Name)
			if _, err := os.Stat(wants(sdir)); err != nil || !info.Approved {
				continue
			}
			_ = s.Start(studio.WithActor(ctx, "Studio"), m.ID, info.Name)
		}
	}
}

// Close ends every service.
func (s *Supervisor) Close() {
	s.mu.Lock()
	var all []*process
	for k, p := range s.live {
		all = append(all, p)
		delete(s.live, k)
	}
	s.mu.Unlock()
	for _, p := range all {
		s.end(p)
	}
}

func (s *Supervisor) address(ctx context.Context, id, name string) (string, error) {
	if err := s.Start(ctx, id, name); err != nil {
		return "", err
	}
	s.mu.Lock()
	p := s.live[key(id, name)]
	s.mu.Unlock()
	if p == nil {
		return "", fmt.Errorf("the service %s is not running", name)
	}
	return "http://127.0.0.1:" + strconv.Itoa(p.port), nil
}

// Call sends one POST with a JSON body to a service, starting it when it is approved and not running, and
// returns its answer. An answer that is not a success is an error with the service's own short words.
func (s *Supervisor) Call(ctx context.Context, id, name, path string, body any) ([]byte, error) {
	if path == "" {
		path = "/run"
	}
	if !strings.HasPrefix(path, "/") || strings.Contains(path, "..") {
		return nil, fmt.Errorf("%q is not a path under the service; it starts with /", path)
	}
	base, err := s.address(ctx, id, name)
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, CallTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+path, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, fmt.Errorf("the service %s did not answer in time", name)
		}
		return nil, fmt.Errorf("the service %s could not be reached; its log may say why", name)
	}
	defer res.Body.Close()
	answer, err := io.ReadAll(io.LimitReader(res.Body, MaxAnswer+1))
	if err != nil {
		return nil, fmt.Errorf("the answer of the service %s could not be read", name)
	}
	if len(answer) > MaxAnswer {
		return nil, fmt.Errorf("the answer of the service %s is larger than %d MB", name, MaxAnswer>>20)
	}
	if res.StatusCode < 200 || res.StatusCode > 299 {
		words := strings.Join(strings.Fields(string(answer)), " ")
		if len(words) > 300 {
			words = words[:300]
		}
		return nil, fmt.Errorf("the service %s answered %d: %s", name, res.StatusCode, words)
	}
	return answer, nil
}

// Prepare gets a project's services ready to be handed over to a kind of machine: each approved Go service is
// built for it, so the machine it goes to needs no Go. It returns what the person handing over should know.
func (s *Supervisor) Prepare(ctx context.Context, id, target string) ([]string, error) {
	projectDir, err := s.rt.Store.Dir(id)
	if err != nil {
		return nil, err
	}
	list, err := List(projectDir)
	if err != nil {
		return nil, err
	}
	var notes []string
	for _, info := range list {
		dir, _ := Dir(projectDir, info.Name)
		switch {
		case !info.Approved:
			notes = append(notes, fmt.Sprintf("The service %s is not approved as its code is now, so it will not run where this goes. Read and approve it, then hand the project over again.", info.Name))
			continue
		case info.Language == "go":
			if _, err := os.Stat(Program(dir, target)); err == nil && isBuilt(Program(dir, target)+".json", info.Digest, target) {
				continue
			}
			if err := s.BuildGo(ctx, s.log(id, info.Name), dir, info, target); err != nil {
				return nil, fmt.Errorf("the service %s could not be built for %s: %w", info.Name, target, err)
			}
		default:
			notes = append(notes, fmt.Sprintf("The service %s is Python: the machine this goes to needs Python 3, and the first start installs its libraries there, which needs the network.", info.Name))
		}
		for _, name := range info.Env {
			notes = append(notes, fmt.Sprintf("The service %s reads the environment variable %s; set it where this runs.", info.Name, name))
		}
	}
	return notes, nil
}

// Called records that an agent tried a service, with the size of the answer and nothing of what it said.
func (s *Supervisor) Called(ctx context.Context, id, name, path string, size int) {
	if path == "" {
		path = "/run"
	}
	s.rt.Audit(ctx, id, "service.called", name, fmt.Sprintf("Called at %s; it answered %d bytes", path, size), "")
}

// Proxy passes a request on to a running service. One that is not running is not started by a request from a page.
func (s *Supervisor) Proxy(id, name string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		p := s.live[key(id, name)]
		s.mu.Unlock()
		if p == nil {
			http.Error(w, "the service is not running", http.StatusServiceUnavailable)
			return
		}
		target, _ := url.Parse("http://127.0.0.1:" + strconv.Itoa(p.port))
		proxy := &httputil.ReverseProxy{Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(target)
			// The service has no use for the person's sign-in or Studio's cookies.
			pr.Out.Header.Del("Authorization")
			pr.Out.Header.Del("Cookie")
		}, FlushInterval: -1}
		proxy.ServeHTTP(w, r)
	})
}
