package main

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestFeedKeepsNoToolDataFromHooks(t *testing.T) {
	feed := NewFeedRelay()
	server := httptest.NewServer(feed)
	defer server.Close()
	body := `{"hook_event_name":"PreToolUse","session_id":"s","tool_name":"Write","tool_use_id":"t1","tool_input":{"content":"SECRET FILE"},"transcript_path":"/home/me/t.jsonl","nested":{"a":1}}`
	res, err := http.Post(server.URL+"/api/diorama/feed?source=claude-code", "application/json", strings.NewReader(body))
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("post: %v %v", err, res.Status)
	}
	m := feed.kept[0]
	if m.Format != "FEED_FORMAT_HOOK" || m.Source != "claude-code" {
		t.Fatalf("format %q source %q", m.Format, m.Source)
	}
	if strings.Contains(m.JSON, "SECRET") || strings.Contains(m.JSON, "t.jsonl") || strings.Contains(m.JSON, "nested") || !strings.Contains(m.JSON, `"tool_name":"Write"`) {
		t.Fatalf("kept %s", m.JSON)
	}
}

func TestFeedRefusesWhatAWebPageCouldSendUnasked(t *testing.T) {
	server := httptest.NewServer(NewFeedRelay())
	defer server.Close()
	for _, path := range []string{"/api/diorama/feed", "/v1/traces"} {
		res, _ := http.Post(server.URL+path, "text/plain", strings.NewReader(`{}`))
		if res.StatusCode != http.StatusUnsupportedMediaType {
			t.Fatalf("%s took text/plain: %s", path, res.Status)
		}
	}
}

func TestFeedStreamsWhatIsKeptThenLive(t *testing.T) {
	feed := NewFeedRelay()
	server := httptest.NewServer(feed)
	defer server.Close()
	_, _ = http.Post(server.URL+"/v1/traces", "application/x-protobuf", strings.NewReader("\x0a\x00"))
	_, _ = http.Post(server.URL+"/api/diorama/feed", "application/json", strings.NewReader(`{"kind":"ask","other":"Bot"}`))

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", server.URL+"/api/diorama/feed/stream?after=1", nil)
	req.Header.Set("Origin", "https://evil.example")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("another site may read the feed")
	}
	lines := bufio.NewScanner(res.Body)
	next := func() feedMessage {
		for lines.Scan() {
			if data, ok := strings.CutPrefix(lines.Text(), "data: "); ok {
				var m feedMessage
				_ = json.Unmarshal([]byte(data), &m)
				return m
			}
		}
		t.Fatal("stream ended")
		return feedMessage{}
	}
	if m := next(); m.Seq != "2" || m.Format != "FEED_FORMAT_BEAT" {
		t.Fatalf("first after 1: %+v", m)
	}
	go func() {
		time.Sleep(100 * time.Millisecond)
		_, _ = http.Post(server.URL+"/v1/traces", "application/json", strings.NewReader(`{"resourceSpans":[]}`))
	}()
	if m := next(); m.Seq != "3" || m.Format != "FEED_FORMAT_OTLP_JSON" {
		t.Fatalf("live: %+v", m)
	}
	if feed.kept[0].Protobuf != "CgA=" {
		t.Fatalf("protobuf kept as %q", feed.kept[0].Protobuf)
	}
}

func TestFeedLetsTheAppsWebViewRead(t *testing.T) {
	for origin, ok := range map[string]bool{"wails://wails": true, "http://wails.localhost": true, "wails://wails.localhost:34115": true, "http://localhost:3000": false, "https://wails.localhost.evil.com": false} {
		if wailsOrigin(origin) != ok {
			t.Errorf("%s: %v", origin, !ok)
		}
	}
}
