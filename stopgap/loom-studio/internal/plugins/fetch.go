package plugins

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
)

// leftOut are folders never copied: a repository's history and what tools download.
var leftOut = map[string]bool{".git": true, "node_modules": true, ".venv": true, "__pycache__": true}

// budget counts what a copy has taken, and refuses more than a plugin should be.
type budget struct {
	files int
	bytes int64
}

func (b *budget) add(size int64) error {
	b.files++
	b.bytes += size
	switch {
	case size > MaxFile:
		return fmt.Errorf("it has a file larger than %d MB; a plugin is guidance and recipes, not data", MaxFile>>20)
	case b.files > MaxFiles:
		return fmt.Errorf("it has more than %d files", MaxFiles)
	case b.bytes > MaxTotal:
		return fmt.Errorf("it is larger than %d MB", MaxTotal>>20)
	}
	return nil
}

// copyFolder copies a folder's regular files. Links are not followed and not copied.
func copyFolder(from, to string) error {
	info, err := os.Stat(from)
	if err != nil || !info.IsDir() {
		return fmt.Errorf("there is no folder %s on this machine", from)
	}
	var spent budget
	return filepath.WalkDir(from, func(at string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(from, at)
		if err != nil {
			return err
		}
		if d.IsDir() {
			if leftOut[d.Name()] && rel != "." {
				return filepath.SkipDir
			}
			return os.MkdirAll(filepath.Join(to, rel), 0o755)
		}
		if !d.Type().IsRegular() || d.Name() == sourceFile {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		if err := spent.add(info.Size()); err != nil {
			return err
		}
		in, err := os.Open(at)
		if err != nil {
			return err
		}
		defer in.Close()
		return writeFile(filepath.Join(to, rel), io.LimitReader(in, MaxFile+1))
	})
}

func writeFile(at string, from io.Reader) error {
	if err := os.MkdirAll(filepath.Dir(at), 0o755); err != nil {
		return err
	}
	out, err := os.OpenFile(at, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, from)
	if closed := out.Close(); err == nil {
		err = closed
	}
	return err
}

// repository is a place on GitHub: a repository, optionally a folder in it and a branch, tag or commit.
type repository struct {
	owner, repo, path, ref string
}

func (r repository) String() string {
	out := r.owner + "/" + r.repo
	if r.path != "" {
		out += "/" + r.path
	}
	return out
}

var (
	ownerName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9-]{0,38}$`)
	repoName  = regexp.MustCompile(`^[A-Za-z0-9._-]{1,100}$`)
	refName   = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$`)
)

// parseGitHub reads owner/repo, owner/repo/path, either with @ref, or a github.com address of a repository
// or of a folder in one (…/tree/ref/path; the ref is then one word, so a branch with a slash is given with @).
func parseGitHub(text string) (repository, error) {
	wrong := errors.New("give a folder's whole path, or a place on GitHub as owner/repo, owner/repo/folder, either with @branch, or its github.com address")
	var r repository
	if strings.Contains(text, "://") {
		u, err := url.Parse(text)
		if err != nil || u.Scheme != "https" || !strings.EqualFold(u.Host, "github.com") || u.User != nil {
			return r, wrong
		}
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		if len(parts) < 2 {
			return r, wrong
		}
		r.owner, r.repo = parts[0], strings.TrimSuffix(parts[1], ".git")
		if len(parts) >= 4 && parts[2] == "tree" {
			r.ref, r.path = parts[3], strings.Join(parts[4:], "/")
		} else if len(parts) > 2 {
			return r, wrong
		}
	} else {
		text, r.ref, _ = strings.Cut(text, "@")
		parts := strings.Split(strings.Trim(text, "/"), "/")
		if len(parts) < 2 {
			return r, wrong
		}
		r.owner, r.repo, r.path = parts[0], parts[1], strings.Join(parts[2:], "/")
	}
	if !ownerName.MatchString(r.owner) || !repoName.MatchString(r.repo) || r.repo == "." || r.repo == ".." {
		return r, wrong
	}
	if r.ref != "" && (!refName.MatchString(r.ref) || strings.Contains(r.ref, "..")) {
		return r, fmt.Errorf("%q is not a branch, tag or commit", r.ref)
	}
	if r.path != "" {
		if clean := path.Clean(r.path); clean != r.path || !filepath.IsLocal(filepath.FromSlash(r.path)) {
			return r, fmt.Errorf("%q is not a folder in a repository", r.path)
		}
	}
	return r, nil
}

var envName = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)

var tokenLike = regexp.MustCompile(`^(gh[pousr]_|github_pat_)|^[A-Za-z0-9_]{60,}$`)

// fetchGitHub downloads a repository as GitHub packs it and unpacks the folder asked for into to. It returns
// the commit that was fetched. The token is read from the environment variable secret names, and is sent to
// GitHub's API only: Go's client drops it when GitHub answers with the address of the download.
func (m *Manager) fetchGitHub(ctx context.Context, r repository, secret, to string) (string, error) {
	token := ""
	if secret != "" {
		// A token is letters, digits and underscores too, so one typed here by mistake is told by how GitHub's
		// tokens begin, and is never repeated.
		if !envName.MatchString(secret) || tokenLike.MatchString(secret) {
			return "", errors.New("give the NAME of the environment variable that holds the GitHub token, not the token")
		}
		if token = m.getenv(secret); token == "" {
			return "", fmt.Errorf("the environment variable %s is not set where Studio runs. Set it and start Studio again", secret)
		}
	}
	address := fmt.Sprintf("%s/repos/%s/%s/tarball", m.github, r.owner, r.repo)
	if r.ref != "" {
		address += "/" + r.ref
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "loom-studio")
	req.Header.Set("Accept", "application/vnd.github+json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := m.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("GitHub could not be reached for %s/%s", r.owner, r.repo)
	}
	defer res.Body.Close()
	switch {
	case res.StatusCode == http.StatusNotFound:
		if token == "" {
			return "", fmt.Errorf("GitHub has no public %s/%s%s. For a private repository, name the environment variable that holds a token", r.owner, r.repo, at(r.ref))
		}
		return "", fmt.Errorf("GitHub has no %s/%s%s that this token can read", r.owner, r.repo, at(r.ref))
	case res.StatusCode == http.StatusUnauthorized:
		return "", errors.New("GitHub refused the token")
	case res.StatusCode == http.StatusForbidden || res.StatusCode == http.StatusTooManyRequests:
		return "", errors.New("GitHub refused: the token may not read this repository, or too much was asked of GitHub for now")
	case res.StatusCode != http.StatusOK:
		return "", fmt.Errorf("GitHub answered %d for %s/%s", res.StatusCode, r.owner, r.repo)
	}

	zipped, err := gzip.NewReader(io.LimitReader(res.Body, 4*MaxTotal))
	if err != nil {
		return "", errors.New("what GitHub sent is not a repository")
	}
	packed := tar.NewReader(zipped)
	var spent budget
	commit, top, found := "", "", false
	for entries := 0; ; entries++ {
		h, err := packed.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", errors.New("what GitHub sent could not be unpacked")
		}
		if entries > 200_000 {
			return "", errors.New("the repository has too many files to look through; name a smaller one")
		}
		if h.Typeflag == tar.TypeXGlobalHeader {
			if c := h.PAXRecords["comment"]; len(c) == 40 {
				commit = c
			}
			continue
		}
		// Everything is under one folder, owner-repo-commit.
		first, rest, _ := strings.Cut(strings.TrimPrefix(path.Clean("/"+h.Name), "/"), "/")
		if top == "" {
			top = first
		}
		if first != top || rest == "" {
			continue
		}
		if r.path != "" {
			var ok bool
			if rest, ok = strings.CutPrefix(rest, r.path+"/"); !ok {
				continue
			}
		}
		if h.Typeflag != tar.TypeReg || !filepath.IsLocal(filepath.FromSlash(rest)) {
			continue
		}
		skip := false
		for _, part := range strings.Split(rest, "/") {
			skip = skip || leftOut[part] || part == sourceFile
		}
		if skip {
			continue
		}
		if err := spent.add(h.Size); err != nil {
			return "", err
		}
		if err := writeFile(filepath.Join(to, filepath.FromSlash(rest)), io.LimitReader(packed, MaxFile+1)); err != nil {
			return "", err
		}
		found = true
	}
	if !found {
		if r.path != "" {
			return "", fmt.Errorf("%s/%s has no folder %s%s", r.owner, r.repo, r.path, at(r.ref))
		}
		return "", fmt.Errorf("%s/%s is empty", r.owner, r.repo)
	}
	if commit == "" {
		if i := strings.LastIndex(top, "-"); i >= 0 {
			commit = top[i+1:]
		}
	}
	return commit, nil
}

func at(ref string) string {
	if ref == "" {
		return ""
	}
	return " at " + ref
}
