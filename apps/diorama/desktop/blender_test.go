package main

import (
	"context"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strings"
	"testing"
)

func TestRenderArgsKeepValuesApart(t *testing.T) {
	args := renderArgs("/tmp/s.py", "/tmp/b.json", "/home/me/my story; rm -rf.mp4", RenderOptions{Engine: "$(boom)", Percent: 500, Still: -1, SaveBlend: true})
	joined := strings.Join(args, "|")
	if !strings.Contains(joined, "--engine|auto") || !strings.Contains(joined, "--percent|100") {
		t.Fatalf("unknown engine and out-of-range percent should fall back: %v", args)
	}
	if !strings.Contains(joined, "--out|/home/me/my story; rm -rf.mp4") {
		t.Fatalf("the output path should be one argument: %v", args)
	}
	if !strings.Contains(joined, "--save-blend|/home/me/my story; rm -rf.blend") || strings.Contains(joined, "--still") {
		t.Fatalf("video with a .blend: %v", args)
	}
}

func TestRunBlenderReadsProgress(t *testing.T) {
	if goruntime.GOOS == "windows" {
		t.Skip("uses a shell script as a stand-in for Blender")
	}
	fake := filepath.Join(t.TempDir(), "blender")
	os.WriteFile(fake, []byte("#!/bin/sh\necho 'Fra:1 noise'\necho 'DIORAMA progress 1 3'\necho 'DIORAMA progress 3 3'\necho 'DIORAMA wrote out.mp4'\n"), 0o755)
	var seen []RenderProgress
	final := runBlender(context.Background(), fake, nil, func(p RenderProgress) { seen = append(seen, p) })
	if final.State != "done" || final.Done != 3 || final.Total != 3 {
		t.Fatalf("final %+v", final)
	}
	if len(seen) != 3 || seen[0].Done != 1 || seen[2].Line != "wrote out.mp4" {
		t.Fatalf("progress %+v", seen)
	}

	failing := filepath.Join(t.TempDir(), "blender")
	os.WriteFile(failing, []byte("#!/bin/sh\necho 'Traceback: something broke'\nexit 1\n"), 0o755)
	if got := runBlender(context.Background(), failing, nil, func(RenderProgress) {}); got.State != "failed" || !strings.Contains(got.Line, "something broke") {
		t.Fatalf("failure %+v", got)
	}
}

func TestFindBlenderHonoursTheSetting(t *testing.T) {
	if got := findBlender(filepath.Join(t.TempDir(), "missing")); got != "" {
		t.Fatalf("a configured path that does not exist is not replaced by a guess: %q", got)
	}
}
