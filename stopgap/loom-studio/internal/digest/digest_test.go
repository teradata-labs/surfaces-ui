package digest

import (
	"encoding/json"
	"os"
	"testing"
)

// The vectors were written by @surfaces-ui/data (canonicalJson and
// contentDigest), so this test is what holds the two sides together.
// Regenerate them with scripts/digest-vectors.mjs when Surfaces UI moves.
func TestMatchesSurfacesUI(t *testing.T) {
	raw, err := os.ReadFile("testdata/vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors []struct{ Input, Canonical, Digest string }
	if err := json.Unmarshal(raw, &vectors); err != nil {
		t.Fatal(err)
	}
	if len(vectors) < 20 {
		t.Fatalf("only %d vectors", len(vectors))
	}
	for _, v := range vectors {
		got, err := CanonicalJSON([]byte(v.Input))
		if err != nil {
			t.Errorf("%s: %v", v.Input, err)
			continue
		}
		if string(got) != v.Canonical {
			t.Errorf("canonical of %s\n got %s\nwant %s", v.Input, got, v.Canonical)
		}
		d, _ := OfJSON([]byte(v.Input))
		if d != v.Digest {
			t.Errorf("digest of %s: got %s want %s", v.Input, d, v.Digest)
		}
	}
}

func TestStructsAndMapsAgree(t *testing.T) {
	type args struct {
		ID     int    `json:"id"`
		Reason string `json:"reason,omitempty"`
	}
	a, err := Of(map[string]any{"operation": "close", "args": args{ID: 7}})
	if err != nil {
		t.Fatal(err)
	}
	b, _ := OfJSON([]byte(`{"args":{"id":7},"operation":"close"}`))
	if a != b {
		t.Fatalf("%s != %s", a, b)
	}
}

func TestRefusesWhatJSONCannotHold(t *testing.T) {
	for _, bad := range []string{``, `{"a":1} 2`, `{"a":`} {
		if _, err := CanonicalJSON([]byte(bad)); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
}
