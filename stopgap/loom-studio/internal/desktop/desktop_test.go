package desktop

import (
	"strings"
	"testing"
)

func TestPageGoesToTheServerAndEscapesItsAddress(t *testing.T) {
	page := Page(`http://127.0.0.1:5240/?a="><script>`)
	if strings.Contains(page, "<script>") || !strings.Contains(page, "http://127.0.0.1:5240/?a=&#34;&gt;&lt;script&gt;") {
		t.Fatalf("the address is not escaped: %s", page)
	}
	if !strings.Contains(Page("http://127.0.0.1:5240"), `content="0;url=http://127.0.0.1:5240"`) {
		t.Fatal("the page does not go to the server")
	}
}
