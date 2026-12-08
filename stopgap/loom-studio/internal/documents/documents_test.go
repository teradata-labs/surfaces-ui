package documents_test

import (
	"archive/zip"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/teradata-labs/loom-studio/internal/documents"
)

func TestAPDFIsReadPageByPage(t *testing.T) {
	pages, err := documents.Pages("testdata/policy.pdf")
	if err != nil {
		t.Fatal(err)
	}
	if len(pages) != 2 {
		t.Fatalf("%d pages", len(pages))
	}
	for _, want := range []string{"Returns policy", "Goods may be returned within 30 days of delivery.", "Café vouchers – including “gift” ones – are final."} {
		if !strings.Contains(pages[0], want) {
			t.Errorf("page 1 does not say %q:\n%s", want, pages[0])
		}
	}
	if !strings.Contains(pages[1], "Delivery to Germany takes two working days.") || strings.Contains(pages[1], "Returns policy") {
		t.Errorf("page 2:\n%s", pages[1])
	}
}

func TestAScanIsSaidToHaveNoText(t *testing.T) {
	if _, err := documents.Pages("testdata/scan.pdf"); !errors.Is(err, documents.ErrNoText) {
		t.Fatalf("a PDF with no text: %v", err)
	}
	dir := t.TempDir()
	bad := filepath.Join(dir, "broken.pdf")
	os.WriteFile(bad, []byte("%PDF-1.4\nthis is not a PDF at all"), 0o644)
	if _, err := documents.Pages(bad); err == nil || errors.Is(err, documents.ErrNoText) {
		t.Fatalf("a broken PDF: %v", err)
	}
	picture := filepath.Join(dir, "photo.png")
	os.WriteFile(picture, []byte{0x89, 'P', 'N', 'G'}, 0o644)
	if _, err := documents.Pages(picture); !errors.Is(err, documents.ErrKind) {
		t.Fatalf("a picture: %v", err)
	}
}

func TestWordTextAndWebPagesAreRead(t *testing.T) {
	dir := t.TempDir()
	docx := filepath.Join(dir, "letter.docx")
	f, _ := os.Create(docx)
	z := zip.NewWriter(f)
	w, _ := z.Create("word/document.xml")
	w.Write([]byte(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:r><w:t>Dear customer,</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">your order </w:t></w:r><w:r><w:t>has shipped &amp; is on its way.</w:t></w:r></w:p></w:body></w:document>`))
	z.Close()
	f.Close()
	pages, err := documents.Pages(docx)
	if err != nil || len(pages) != 1 || pages[0] != "Dear customer,\n\nyour order has shipped & is on its way." {
		t.Fatalf("%q %v", pages, err)
	}
	page := filepath.Join(dir, "page.html")
	os.WriteFile(page, []byte("<html><head><title>x</title><style>p{color:red}</style></head><body><h1>Opening hours</h1><p>Monday to Friday, 9&ndash;17.</p><script>track()</script></body></html>"), 0o644)
	pages, err = documents.Pages(page)
	if err != nil || pages[0] != "Opening hours\n\nMonday to Friday, 9–17." {
		t.Fatalf("%q %v", pages, err)
	}
	text := filepath.Join(dir, "notes.txt")
	os.WriteFile(text, []byte("First page.\fSecond page."), 0o644)
	if pages, err = documents.Pages(text); err != nil || len(pages) != 2 || pages[1] != "Second page." {
		t.Fatalf("%q %v", pages, err)
	}
}

func TestPassagesEndWhereSentencesDoAndOverlap(t *testing.T) {
	pages, err := documents.Pages("testdata/policy.pdf")
	if err != nil {
		t.Fatal(err)
	}
	passages := documents.Cut(pages, 400, 80)
	if len(passages) < 4 {
		t.Fatalf("%d passages", len(passages))
	}
	last := 0
	for i, p := range passages {
		if n := utf8.RuneCountInString(p.Text); n > 400 || n == 0 {
			t.Errorf("passage %d has %d characters", p.Number, n)
		}
		if p.Number != i+1 || p.Page < last {
			t.Errorf("passage %d is numbered %d, on page %d", i+1, p.Number, p.Page)
		}
		last = p.Page
		// A passage on the same page as the one before starts with words the one before ended with.
		if i > 0 && passages[i-1].Page == p.Page {
			head := []rune(p.Text)
			head = head[:min(20, len(head))]
			if !strings.Contains(passages[i-1].Text, string(head)) {
				t.Errorf("passage %d does not overlap the one before: %q", p.Number, string(head))
			}
		}
	}
	if passages[len(passages)-1].Page != 2 {
		t.Errorf("the last passage is on page %d", passages[len(passages)-1].Page)
	}
	// Most passages end at the end of a sentence.
	ends := 0
	for _, p := range passages {
		if strings.HasSuffix(p.Text, ".") {
			ends++
		}
	}
	if ends < len(passages)-1 {
		t.Errorf("%d of %d passages end with a sentence", ends, len(passages))
	}
	// Text with nowhere to break is still cut, and nothing is lost or repeated without end.
	long := strings.Repeat("x", 1000)
	if got := documents.Cut([]string{long}, 300, 50); len(got) < 4 || len(got) > 5 {
		t.Errorf("%d passages of unbroken text", len(got))
	}
}
