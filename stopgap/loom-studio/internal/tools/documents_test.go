package tools

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestADocumentIsReadAsTextWithItsPagesMarked(t *testing.T) {
	pdf := filepath.Join("..", "documents", "testdata", "policy.pdf")
	out, err := documentText(pdf, "policy.pdf", 0)
	if err != nil {
		t.Fatal(err)
	}
	first, second := strings.Index(out.Text, "[page 1]"), strings.Index(out.Text, "[page 2]")
	if first != 0 || second < 0 || out.Truncated || !strings.Contains(out.Text[second:], "Delivery to Germany takes two working days.") {
		t.Fatalf("%q", out.Text)
	}
	if _, err := documentText(filepath.Join("..", "documents", "testdata", "scan.pdf"), "scan.pdf", 0); err == nil || !strings.Contains(err.Error(), "scan") {
		t.Fatalf("a scan: %v", err)
	}
	// A long document comes in parts, and the parts are the whole of it.
	long := filepath.Join(t.TempDir(), "long.html")
	body := strings.Repeat("<p>Größe und Maße sind wichtig.</p>", 4000)
	os.WriteFile(long, []byte("<html><body>"+body+"</body></html>"), 0o644)
	var all strings.Builder
	from, parts := 0, 0
	for {
		part, err := documentText(long, "long.html", from)
		if err != nil {
			t.Fatal(err)
		}
		if len(part.Text) > MaxFileBytes {
			t.Fatalf("a part of %d bytes", len(part.Text))
		}
		all.WriteString(part.Text)
		parts++
		if !part.Truncated {
			break
		}
		from = part.Next
	}
	if parts < 2 || strings.Count(all.String(), "Größe und Maße sind wichtig.") != 4000 {
		t.Errorf("%d parts holding %d sentences", parts, strings.Count(all.String(), "Größe und Maße sind wichtig."))
	}
}
