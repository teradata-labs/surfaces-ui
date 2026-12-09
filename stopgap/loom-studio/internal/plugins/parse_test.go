package plugins

import "testing"

func TestPlacesOnGitHub(t *testing.T) {
	for text, want := range map[string]repository{
		"acme/kit":                                    {owner: "acme", repo: "kit"},
		"acme/kit@v2":                                 {owner: "acme", repo: "kit", ref: "v2"},
		"acme/kit/plugins/retail@release/1.x":         {owner: "acme", repo: "kit", path: "plugins/retail", ref: "release/1.x"},
		"https://github.com/acme/kit":                 {owner: "acme", repo: "kit"},
		"https://github.com/acme/kit.git":             {owner: "acme", repo: "kit"},
		"https://github.com/acme/kit/tree/main/a/b":   {owner: "acme", repo: "kit", path: "a/b", ref: "main"},
		"https://github.com/acme/kit/tree/0a1b2c3d4e": {owner: "acme", repo: "kit", ref: "0a1b2c3d4e"},
	} {
		got, err := parseGitHub(text)
		if err != nil || got != want {
			t.Errorf("%s: %+v %v", text, got, err)
		}
	}
	for _, text := range []string{"kit", "acme/kit/../../etc", "acme/kit@../x", "https://gitlab.com/acme/kit", "http://github.com/acme/kit",
		"https://token@github.com/acme/kit", "https://github.com/acme/kit/blob/main/x.md", "acme/..", "-x/kit", "acme/kit@" + "a b"} {
		if got, err := parseGitHub(text); err == nil {
			t.Errorf("%s was read as %+v", text, got)
		}
	}
}

func TestTheHeadOfASkill(t *testing.T) {
	name, description, body := front("---\nname: Churn Review\ndescription: >\n  Use when asked why\n  customers leave.\n---\n\n# How\n\nLook first.\n")
	if name != "Churn Review" || description != "Use when asked why customers leave." || body != "\n# How\n\nLook first.\n" {
		t.Fatalf("%q %q %q", name, description, body)
	}
	// A colon in a description with no quotes is not YAML, and is how many skills are written.
	if name, description, _ := front("---\nname: dashboard-design\ndescription: Use for dashboards. Applies the principles: one screen.\n---\nBody\n"); name != "dashboard-design" || description != "Use for dashboards. Applies the principles: one screen." {
		t.Fatalf("%q %q", name, description)
	}
	if name, description, body := front("# No head\n"); name != "" || description != "" || body != "# No head\n" {
		t.Fatalf("%q %q %q", name, description, body)
	}
}
