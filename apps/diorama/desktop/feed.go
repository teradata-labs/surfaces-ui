package main

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// FeedRelay is Diorama's live feed, the same as server/feed.ts serves in the Vite dev server (keep the two in step).
// Any harness posts what its agents do; the page follows the feed and plays it as a story.
//
//	POST   /v1/traces                OTLP/HTTP traces, protobuf or JSON (Loom, or any OpenTelemetry exporter)
//	POST   /api/diorama/feed         JSON: a Claude Code hook payload, trace events, or a FeedBeat
//	GET    /api/diorama/feed/stream  server-sent events, one FeedMessage (proto3 JSON) each; ?after=<seq>
//	DELETE /api/diorama/feed         forget what is kept
//
// It only relays. What it keeps is bounded, and a hook payload loses its tool input, tool output and transcript path
// before it is kept.
type FeedRelay struct {
	mu        sync.Mutex
	kept      []feedMessage
	seq       uint64
	listeners map[chan feedMessage]struct{}
	// Origins of the app's own web view, which may read the stream from another origin.
	allowOrigin func(string) bool
}

type feedMessage struct {
	Seq          string `json:"seq"`
	ReceivedAtMs string `json:"receivedAtMs"`
	Format       string `json:"format"`
	JSON         string `json:"json,omitempty"`
	Protobuf     string `json:"protobuf,omitempty"`
	Source       string `json:"source,omitempty"`
}

const (
	feedKeep    = 2000
	feedMaxBody = 8 << 20
	hookText    = 300
)

// hookDropped are the keys a hook payload loses before it is kept.
var hookDropped = map[string]bool{"tool_input": true, "tool_response": true, "transcript_path": true, "agent_transcript_path": true, "cwd": true}

func NewFeedRelay() *FeedRelay {
	return &FeedRelay{listeners: map[chan feedMessage]struct{}{}, allowOrigin: wailsOrigin}
}

// The web view's own origins: wails://wails on macOS and Linux, http://wails.localhost on Windows.
var wailsOriginPattern = regexp.MustCompile(`^(wails://wails(\.localhost)?(:\d+)?|https?://wails\.localhost(:\d+)?)$`)

func wailsOrigin(origin string) bool { return wailsOriginPattern.MatchString(origin) }

func (f *FeedRelay) add(format string, jsonBody string, protobuf []byte, source string) feedMessage {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.seq++
	m := feedMessage{Seq: strconv.FormatUint(f.seq, 10), ReceivedAtMs: strconv.FormatInt(time.Now().UnixMilli(), 10), Format: format, JSON: jsonBody}
	if len(protobuf) > 0 {
		m.Protobuf = base64.StdEncoding.EncodeToString(protobuf)
	}
	if len(source) > 40 {
		source = source[:40]
	}
	m.Source = source
	f.kept = append(f.kept, m)
	if len(f.kept) > feedKeep {
		f.kept = append([]feedMessage(nil), f.kept[len(f.kept)-feedKeep:]...)
	}
	for l := range f.listeners {
		select {
		case l <- m:
		default:
			// A page that cannot keep up misses this one; it asks again from its last seq when it reconnects.
		}
	}
	return m
}

// ServeHTTP handles the feed's routes; anything else is not found.
func (f *FeedRelay) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch {
	case r.URL.Path == "/v1/traces" && r.Method == http.MethodPost:
		f.otlp(w, r)
	case r.URL.Path == "/api/diorama/feed/stream" && r.Method == http.MethodGet:
		f.stream(w, r)
	case r.URL.Path == "/api/diorama/feed/stream" && r.Method == http.MethodOptions:
		f.cors(w, r)
		w.WriteHeader(http.StatusNoContent)
	case r.URL.Path == "/api/diorama/feed" && r.Method == http.MethodPost:
		f.post(w, r)
	case r.URL.Path == "/api/diorama/feed" && r.Method == http.MethodDelete:
		f.mu.Lock()
		f.kept = nil
		f.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	default:
		http.NotFound(w, r)
	}
}

// cors lets the app's own web view read the stream; no other site may.
func (f *FeedRelay) cors(w http.ResponseWriter, r *http.Request) {
	if origin := r.Header.Get("Origin"); origin != "" && f.allowOrigin(origin) {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Vary", "Origin")
	}
}

func readBody(r *http.Request) ([]byte, error) {
	body, err := io.ReadAll(io.LimitReader(r.Body, feedMaxBody+1))
	if err != nil {
		return nil, err
	}
	if len(body) > feedMaxBody {
		return nil, fmt.Errorf("too large")
	}
	if strings.Contains(strings.ToLower(r.Header.Get("Content-Encoding")), "gzip") {
		zr, err := gzip.NewReader(bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		body, err = io.ReadAll(io.LimitReader(zr, feedMaxBody+1))
		if err != nil || len(body) > feedMaxBody {
			return nil, fmt.Errorf("bad or too large")
		}
	}
	return body, nil
}

func (f *FeedRelay) otlp(w http.ResponseWriter, r *http.Request) {
	kind := strings.ToLower(r.Header.Get("Content-Type"))
	body, err := readBody(r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusRequestEntityTooLarge)
		return
	}
	source := r.Header.Get("X-Diorama-Source")
	switch {
	case strings.Contains(kind, "json"):
		if !json.Valid(body) {
			http.Error(w, "not JSON", http.StatusBadRequest)
			return
		}
		f.add("FEED_FORMAT_OTLP_JSON", string(body), nil, source)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte("{}"))
	case strings.Contains(kind, "protobuf"):
		f.add("FEED_FORMAT_OTLP_PROTOBUF", "", body, source)
		// An empty ExportTraceServiceResponse.
		w.Header().Set("Content-Type", "application/x-protobuf")
		w.WriteHeader(http.StatusOK)
	default:
		http.Error(w, "OTLP as application/x-protobuf or application/json", http.StatusUnsupportedMediaType)
	}
}

func (f *FeedRelay) post(w http.ResponseWriter, r *http.Request) {
	// JSON only: a web page cannot send it here without asking first, and nothing here says yes to another site.
	if !strings.Contains(strings.ToLower(r.Header.Get("Content-Type")), "json") {
		http.Error(w, "send JSON", http.StatusUnsupportedMediaType)
		return
	}
	body, err := readBody(r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusRequestEntityTooLarge)
		return
	}
	var value any
	if err := json.Unmarshal(body, &value); err != nil {
		http.Error(w, "not JSON", http.StatusBadRequest)
		return
	}
	format := feedFormat(r.URL.Query().Get("format"), value)
	text := string(body)
	if format == "FEED_FORMAT_HOOK" {
		trimmed, _ := json.Marshal(trimHook(value))
		text = string(trimmed)
	}
	source := r.URL.Query().Get("source")
	if source == "" {
		source = r.Header.Get("X-Diorama-Source")
	}
	m := f.add(format, text, nil, source)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{"seq": m.Seq})
}

func (f *FeedRelay) stream(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming is not supported here", http.StatusInternalServerError)
		return
	}
	f.cors(w, r)
	after, _ := strconv.ParseUint(r.URL.Query().Get("after"), 10, 64)
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	send := func(m feedMessage) bool {
		data, _ := json.Marshal(m)
		if _, err := fmt.Fprintf(w, "id: %s\ndata: %s\n\n", m.Seq, data); err != nil {
			return false
		}
		flusher.Flush()
		return true
	}
	listener := make(chan feedMessage, 256)
	f.mu.Lock()
	backlog := append([]feedMessage(nil), f.kept...)
	f.listeners[listener] = struct{}{}
	f.mu.Unlock()
	defer func() {
		f.mu.Lock()
		delete(f.listeners, listener)
		f.mu.Unlock()
	}()
	last := after
	for _, m := range backlog {
		if seq, _ := strconv.ParseUint(m.Seq, 10, 64); seq > after {
			if !send(m) {
				return
			}
			last = seq
		}
	}
	flusher.Flush()
	ping := time.NewTicker(15 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case m := <-listener:
			if seq, _ := strconv.ParseUint(m.Seq, 10, 64); seq <= last {
				continue
			}
			if !send(m) {
				return
			}
		case <-ping.C:
			if _, err := io.WriteString(w, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

// trimHook keeps a hook payload's own flat fields, without what a tool was given or returned, with long text cut.
func trimHook(value any) map[string]any {
	out := map[string]any{}
	obj, ok := value.(map[string]any)
	if !ok {
		return out
	}
	for k, v := range obj {
		if hookDropped[k] {
			continue
		}
		switch t := v.(type) {
		case string:
			if r := []rune(t); len(r) > hookText {
				t = string(r[:hookText-1]) + "…"
			}
			out[k] = t
		case float64, bool, nil:
			out[k] = t
		}
	}
	return out
}

func feedFormat(asked string, value any) string {
	switch asked {
	case "hook":
		return "FEED_FORMAT_HOOK"
	case "events":
		return "FEED_FORMAT_TRACE_EVENTS"
	case "beat":
		return "FEED_FORMAT_BEAT"
	case "otlp":
		return "FEED_FORMAT_OTLP_JSON"
	}
	if _, ok := value.([]any); ok {
		return "FEED_FORMAT_TRACE_EVENTS"
	}
	if obj, ok := value.(map[string]any); ok {
		if _, ok := obj["events"].([]any); ok {
			return "FEED_FORMAT_TRACE_EVENTS"
		}
		if _, ok := obj["resourceSpans"]; ok {
			return "FEED_FORMAT_OTLP_JSON"
		}
		if _, ok := obj["hook_event_name"]; ok {
			return "FEED_FORMAT_HOOK"
		}
	}
	return "FEED_FORMAT_BEAT"
}

// ListenFeed serves the feed on a local port (127.0.0.1:5230 unless DIORAMA_FEED_ADDR says otherwise), so harnesses
// outside the app can post to it. It returns the feed's address for the page, or "" when the port is taken (by the
// Vite dev server, which has its own feed, during `wails dev`).
func ListenFeed(addr string, feed *FeedRelay) string {
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return ""
	}
	server := &http.Server{Handler: feed, ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = server.Serve(ln) }()
	return "http://" + ln.Addr().String()
}
