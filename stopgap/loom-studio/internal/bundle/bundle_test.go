package bundle

import (
	"archive/zip"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func valid(id string) bool { return id == "kept" }

// An archive made by someone else, with a name that climbs out of the project, unpacks nothing outside it.
func TestANameThatClimbsOut(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "program")
	f, err := os.Create(exe)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.WriteString("program"); err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)
	zw.SetOffset(int64(len("program")))
	for name, text := range map[string]string{manifestName: `{"project":"kept"}`, projectDir + "../../outside.txt": "x", projectDir + "studio.json": "{}"} {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(text)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	f.Close()

	b, err := Open(exe)
	if err != nil || b == nil {
		t.Fatalf("%v %v", b, err)
	}
	defer b.Close()
	workspace := filepath.Join(dir, "a", "workspace")
	if _, err := b.Unpack(workspace, valid); err == nil || !strings.Contains(err.Error(), "outside the project") {
		t.Fatalf("want a refusal, got %v", err)
	}
	for _, path := range []string{filepath.Join(dir, "a", "outside.txt"), filepath.Join(dir, "outside.txt"), filepath.Join(workspace, "kept")} {
		if _, err := os.Stat(path); !os.IsNotExist(err) {
			t.Errorf("%s was written", path)
		}
	}
	b.Manifest.Project = "../kept"
	if _, err := b.Unpack(workspace, valid); err == nil {
		t.Error("a project id that is a path was taken")
	}
}
