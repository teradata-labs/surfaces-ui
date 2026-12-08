// Package bundle makes and reads a project that travels inside the program
// that serves it: a copy of studiod with an archive added to its end. The
// program runs as it always did; when it finds the archive it unpacks the
// project beside itself, once, and serves that one project.
//
// Nothing secret is in the archive: a project folder holds none.
package bundle

import (
	"archive/zip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// Manifest says what the archive holds and how to serve it.
type Manifest struct {
	// Project is the id of the one project inside.
	Project string `json:"project"`
	Title   string `json:"title"`
	// Agent is true when Loom's server is inside too.
	Agent bool `json:"agent"`
	// Provider and Model are what the agent is started with.
	Provider string `json:"provider,omitempty"`
	Model    string `json:"model,omitempty"`
	// Target is the kind of machine the programs are for, as os/arch.
	Target string `json:"target"`
}

const (
	manifestName = "handover.json"
	projectDir   = "project/"
	loomsName    = "looms"
	// MaxFile is the largest single file taken out of an archive.
	MaxFile = 8 << 30
)

// Create writes dest: the program at studiod followed by an archive of the manifest, the project folder
// (less the files skip names, by their path under the project with forward slashes) and, when looms is not empty, Loom's server. dest must not exist.
func Create(studiod, dest string, m Manifest, project string, skip func(path string) bool, looms string) (files int, err error) {
	out, err := os.OpenFile(dest, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o755)
	if err != nil {
		return 0, err
	}
	defer func() {
		if cerr := out.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			os.Remove(dest)
		}
	}()
	program, err := os.Open(studiod)
	if err != nil {
		return 0, err
	}
	size, err := io.Copy(out, program)
	program.Close()
	if err != nil {
		return 0, err
	}
	zw := zip.NewWriter(out)
	// Offsets in the archive count from the start of the file, so any zip reader can open it.
	zw.SetOffset(size)
	raw, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return 0, err
	}
	w, err := zw.Create(manifestName)
	if err != nil {
		return 0, err
	}
	if _, err := w.Write(raw); err != nil {
		return 0, err
	}
	add := func(path, name string, method uint16) error {
		in, err := os.Open(path)
		if err != nil {
			return err
		}
		defer in.Close()
		w, err := zw.CreateHeader(&zip.FileHeader{Name: name, Method: method})
		if err != nil {
			return err
		}
		_, err = io.Copy(w, in)
		return err
	}
	err = filepath.WalkDir(project, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !d.Type().IsRegular() {
			return nil
		}
		rel, err := filepath.Rel(project, path)
		if err != nil {
			return err
		}
		if skip(filepath.ToSlash(rel)) {
			return nil
		}
		files++
		return add(path, projectDir+filepath.ToSlash(rel), zip.Deflate)
	})
	if err != nil {
		return 0, err
	}
	if looms != "" {
		if err := add(looms, loomsName, zip.Deflate); err != nil {
			return 0, err
		}
	}
	return files, zw.Close()
}

// Bundle is the archive found at the end of a program.
type Bundle struct {
	Manifest Manifest
	file     *os.File
	zip      *zip.Reader
}

// Open reads the archive at the end of the program at exe. It returns nil, with no error, for a program that has none.
func Open(exe string) (*Bundle, error) {
	f, err := os.Open(exe)
	if err != nil {
		return nil, err
	}
	info, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, err
	}
	zr, err := zip.NewReader(f, info.Size())
	if err != nil {
		f.Close()
		if errors.Is(err, zip.ErrFormat) {
			return nil, nil
		}
		return nil, err
	}
	entry, err := zr.Open(manifestName)
	if err != nil {
		f.Close()
		return nil, nil // some other archive; not ours
	}
	defer entry.Close()
	b := &Bundle{file: f, zip: zr}
	if err := json.NewDecoder(io.LimitReader(entry, 1<<20)).Decode(&b.Manifest); err != nil {
		f.Close()
		return nil, fmt.Errorf("the project inside this program cannot be read: %w", err)
	}
	return b, nil
}

// Close lets go of the program's file.
func (b *Bundle) Close() error { return b.file.Close() }

// Unpack puts the project in workspace/<id> and Loom's server in workspace/.bin, and returns the path of
// Loom's server (empty when there is none). A project that is already there is left exactly as it is: it is
// the customer's from the first run on. Loom's server is written again when it differs in size.
func (b *Bundle) Unpack(workspace string, validID func(string) bool) (looms string, err error) {
	id := b.Manifest.Project
	if !validID(id) {
		return "", fmt.Errorf("%q is not a project id", id)
	}
	dir := filepath.Join(workspace, id)
	_, statErr := os.Stat(dir)
	fresh := errors.Is(statErr, os.ErrNotExist)
	// Unpacked beside its place and moved there whole, so a run that was cut short leaves no half project.
	staging := dir + ".unpacking"
	if fresh {
		if err := os.RemoveAll(staging); err != nil {
			return "", err
		}
	}
	for _, entry := range b.zip.File {
		switch {
		case entry.Name == loomsName:
			looms = filepath.Join(workspace, ".bin", loomsName)
			if strings.HasPrefix(b.Manifest.Target, "windows/") {
				looms += ".exe"
			}
			if info, err := os.Stat(looms); err == nil && uint64(info.Size()) == entry.UncompressedSize64 {
				continue
			}
			if err := extract(entry, looms, 0o755); err != nil {
				return "", err
			}
		case fresh && strings.HasPrefix(entry.Name, projectDir) && !entry.FileInfo().IsDir():
			rel := filepath.FromSlash(strings.TrimPrefix(entry.Name, projectDir))
			// A name that would climb out of the project is not ours.
			if !filepath.IsLocal(rel) {
				return "", fmt.Errorf("the archive holds a path outside the project: %q", entry.Name)
			}
			if err := extract(entry, filepath.Join(staging, rel), 0o644); err != nil {
				return "", err
			}
		}
	}
	if fresh {
		if _, err := os.Stat(staging); err != nil {
			return "", errors.New("the program holds no project")
		}
		if err := os.Rename(staging, dir); err != nil {
			return "", err
		}
	}
	return looms, nil
}

func extract(entry *zip.File, dest string, mode os.FileMode) error {
	if entry.UncompressedSize64 > MaxFile {
		return fmt.Errorf("%s is larger than this will unpack", entry.Name)
	}
	in, err := entry.Open()
	if err != nil {
		return err
	}
	defer in.Close()
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return err
	}
	tmp := dest + ".tmp"
	out, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, mode)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, io.LimitReader(in, MaxFile)); err != nil {
		out.Close()
		os.Remove(tmp)
		return err
	}
	if err := out.Close(); err != nil {
		os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, dest)
}
