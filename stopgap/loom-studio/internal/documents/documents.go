// Package documents reads the text of the documents people work from (PDF, Word, text, web pages) and cuts
// it into passages short enough to search and to hand to a model. It reads text that is in the file: a
// scan, which is a picture of a page, has none, and is reported as such, not guessed at.
package documents

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/ledongthuc/pdf"
)

// The limits of what is read.
const (
	// MaxBytes is the largest file read.
	MaxBytes = 64 << 20
	// MaxPages is the most pages read of one document.
	MaxPages = 2000
	// DefaultChars and DefaultOverlap are a passage's length and what it repeats of the one before, in characters.
	DefaultChars   = 1200
	DefaultOverlap = 150
	MinChars       = 200
	MaxChars       = 8000
)

// ErrNoText is returned for a document with no text in it, such as a scan.
var ErrNoText = errors.New("it has no text in it; it is probably a scan, which cannot be read yet")

// ErrKind is returned for a kind of file that is not read.
var ErrKind = errors.New("only PDF, Word (.docx), text, Markdown, HTML and email files are read")

// Readable reports whether a file of this name is a kind that is read.
func Readable(name string) bool {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".pdf", ".docx", ".txt", ".md", ".markdown", ".html", ".htm", ".eml", ".text", ".rst":
		return true
	}
	return false
}

// Pages returns a document's text, page by page. A kind of document with no pages is one page.
func Pages(path string) ([]string, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if info.Size() > MaxBytes {
		return nil, fmt.Errorf("it is larger than %d MB", MaxBytes>>20)
	}
	var pages []string
	switch strings.ToLower(filepath.Ext(path)) {
	case ".pdf":
		pages, err = pdfPages(path)
	case ".docx":
		pages, err = docxPages(path)
	case ".html", ".htm":
		var raw []byte
		if raw, err = os.ReadFile(path); err == nil {
			pages, err = textPages([]byte(stripTags(string(raw))))
		}
	case ".txt", ".md", ".markdown", ".eml", ".text", ".rst":
		var raw []byte
		if raw, err = os.ReadFile(path); err == nil {
			pages, err = textPages(raw)
		}
	default:
		return nil, ErrKind
	}
	if err != nil {
		return nil, err
	}
	any := false
	for i, p := range pages {
		pages[i] = tidy(p)
		any = any || pages[i] != ""
	}
	if !any {
		return nil, ErrNoText
	}
	return pages, nil
}

func textPages(raw []byte) ([]string, error) {
	if !utf8.Valid(raw) || bytes.IndexByte(raw, 0) >= 0 {
		return nil, errors.New("it is not text")
	}
	// A form feed is a page break in plain text.
	return strings.Split(string(raw), "\f"), nil
}

func pdfPages(path string) (pages []string, err error) {
	// The reader panics on some damaged files; a document that cannot be read is an error, not a crash.
	defer func() {
		if r := recover(); r != nil {
			pages, err = nil, errors.New("the PDF is damaged or of a form that cannot be read")
		}
	}()
	f, r, err := pdf.Open(path)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "encrypt") || strings.Contains(strings.ToLower(err.Error()), "password") {
			return nil, errors.New("the PDF is protected with a password")
		}
		return nil, errors.New("the PDF could not be opened: it is damaged or of a form that cannot be read")
	}
	defer f.Close()
	n := r.NumPage()
	if n > MaxPages {
		return nil, fmt.Errorf("it has %d pages, more than the %d that are read", n, MaxPages)
	}
	for i := 1; i <= n; i++ {
		pages = append(pages, pdfPage(r.Page(i)))
	}
	return pages, nil
}

// pdfPage is one page's text in the order the page was written, which is nearly always the order it is
// read in. A page that cannot be read is empty.
func pdfPage(p pdf.Page) (text string) {
	defer func() {
		if recover() != nil {
			text = ""
		}
	}()
	if p.V.IsNull() {
		return ""
	}
	plain, err := p.GetPlainText(nil)
	if err != nil {
		return ""
	}
	return unwrap(plain)
}

// unwrap joins the lines a page broke a paragraph into. A PDF keeps lines, not paragraphs: a line about as
// long as the page's longest was broken by the page's width and runs on; a short one ends a paragraph or is
// a heading.
func unwrap(page string) string {
	lines := strings.Split(page, "\n")
	longest := 0
	for i, line := range lines {
		lines[i] = strings.TrimSpace(line)
		longest = max(longest, utf8.RuneCountInString(lines[i]))
	}
	var b strings.Builder
	for _, line := range lines {
		if line == "" {
			continue
		}
		b.WriteString(line)
		if utf8.RuneCountInString(line)*10 >= longest*7 {
			b.WriteByte(' ')
		} else {
			b.WriteString("\n\n")
		}
	}
	return b.String()
}

// docxPages reads a Word document's paragraphs. Word keeps no pages in the file, so it is one page.
func docxPages(path string) ([]string, error) {
	z, err := zip.OpenReader(path)
	if err != nil {
		return nil, errors.New("the Word file could not be opened")
	}
	defer z.Close()
	for _, f := range z.File {
		if f.Name != "word/document.xml" {
			continue
		}
		in, err := f.Open()
		if err != nil {
			return nil, errors.New("the Word file could not be read")
		}
		defer in.Close()
		var b strings.Builder
		d := xml.NewDecoder(io.LimitReader(in, MaxBytes))
		inText := false
		for {
			tok, err := d.Token()
			if err == io.EOF {
				break
			}
			if err != nil {
				return nil, errors.New("the Word file could not be read")
			}
			switch t := tok.(type) {
			case xml.StartElement:
				switch t.Name.Local {
				case "t":
					inText = true
				case "tab":
					b.WriteByte(' ')
				case "br", "cr":
					b.WriteByte('\n')
				}
			case xml.EndElement:
				switch t.Name.Local {
				case "t":
					inText = false
				case "p":
					b.WriteString("\n\n")
				case "tc":
					b.WriteByte(' ')
				}
			case xml.CharData:
				if inText {
					b.Write(t)
				}
			}
		}
		return []string{b.String()}, nil
	}
	return nil, errors.New("the file is not a Word document")
}

var (
	dropped   = regexp.MustCompile(`(?is)<(script|style|head|noscript)\b.*?</(script|style|head|noscript)>`)
	blockTag  = regexp.MustCompile(`(?i)</?(p|div|br|li|ul|ol|h[1-6]|tr|table|section|article|header|footer|blockquote|pre)\b[^>]*>`)
	anyTag    = regexp.MustCompile(`(?s)<[^>]*>`)
	spaces    = regexp.MustCompile(`[ \t\x{00a0}]+`)
	manyLines = regexp.MustCompile(`\n{3,}`)
)

func stripTags(s string) string {
	s = dropped.ReplaceAllString(s, " ")
	s = blockTag.ReplaceAllString(s, "\n\n")
	s = anyTag.ReplaceAllString(s, "")
	return html.UnescapeString(s)
}

// tidy makes a page's text plain: no control characters, single spaces, at most one empty line.
func tidy(s string) string {
	s = strings.ReplaceAll(strings.ReplaceAll(s, "\r\n", "\n"), "\r", "\n")
	s = strings.Map(func(r rune) rune {
		if r == '\n' || r == '\t' {
			return r
		}
		if unicode.IsControl(r) || r == utf8.RuneError {
			return -1
		}
		return r
	}, s)
	s = spaces.ReplaceAllString(s, " ")
	lines := strings.Split(s, "\n")
	for i, line := range lines {
		lines[i] = strings.TrimSpace(line)
	}
	return strings.TrimSpace(manyLines.ReplaceAllString(strings.Join(lines, "\n"), "\n\n"))
}

// Passage is a piece of a document short enough to search and to hand to a model.
type Passage struct {
	// Page is the page it starts on, from 1.
	Page int
	// Number is its place in the document, from 1.
	Number int
	Text   string
}

// Cut cuts a document's pages into passages of at most chars characters. A passage ends where a paragraph
// or a sentence does when it can, and begins with the last overlap characters of the one before, from the
// start of a word, so a thought cut in two can still be found. Passages do not run across pages.
func Cut(pages []string, chars, overlap int) []Passage {
	if chars <= 0 {
		chars = DefaultChars
	}
	chars = min(max(chars, MinChars), MaxChars)
	if overlap < 0 {
		overlap = DefaultOverlap
	}
	overlap = min(overlap, chars/2)
	var out []Passage
	for i, page := range pages {
		text := []rune(page)
		for start := 0; start < len(text); {
			end := min(start+chars, len(text))
			if end < len(text) {
				end = start + breakAt(text[start:end], chars/2)
			}
			piece := strings.TrimSpace(string(text[start:end]))
			if piece != "" {
				out = append(out, Passage{Page: i + 1, Number: len(out) + 1, Text: piece})
			}
			if end >= len(text) {
				break
			}
			next := end - overlap
			// Begin at the start of a word, and always further on than the last passage began.
			for next < end && next > start && !unicode.IsSpace(text[next-1]) {
				next++
			}
			if next <= start {
				next = end
			}
			start = next
		}
	}
	return out
}

// breakAt finds where to end a passage within text: after the last paragraph, else the last sentence, else
// the last word, that ends in its second part (from least on). With none, the whole of it.
func breakAt(text []rune, least int) int {
	sentence, word := -1, -1
	for i := len(text) - 1; i >= least; i-- {
		switch {
		case text[i] == '\n' && i > 0 && text[i-1] == '\n':
			return i + 1
		case sentence < 0 && i+1 < len(text) && unicode.IsSpace(text[i+1]) && (text[i] == '.' || text[i] == '?' || text[i] == '!' || text[i] == ':' || text[i] == ';'):
			sentence = i + 1
		case word < 0 && unicode.IsSpace(text[i]):
			word = i + 1
		}
	}
	if sentence > 0 {
		return sentence
	}
	if word > 0 {
		return word
	}
	return len(text)
}
