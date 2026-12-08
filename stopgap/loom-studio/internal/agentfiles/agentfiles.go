// Package agentfiles holds what an agent is told about app documents. Both
// files are written from the Surfaces UI catalog by frontend/scripts/agent-files.mjs
// (scripts/gen.sh); do not edit them by hand.
package agentfiles

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

// AppPrompt describes the app document, its rules and the common components.
//
//go:embed app-prompt.md
var AppPrompt string

//go:embed component-docs.json
var componentDocsJSON []byte

var componentDocs = func() map[string]string {
	docs := map[string]string{}
	if err := json.Unmarshal(componentDocsJSON, &docs); err != nil {
		panic(fmt.Sprintf("component-docs.json is not valid: %v", err))
	}
	return docs
}()

// ComponentNames are the catalog's components, sorted.
func ComponentNames() []string {
	names := make([]string, 0, len(componentDocs))
	for name := range componentDocs {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}

// MaxComponentDocs is how many components one call returns, as the library's own tool does.
const MaxComponentDocs = 8

// ComponentDocs returns the documentation of the named components. A name
// the catalog does not have is said so, with the names it does have.
func ComponentDocs(names []string) string {
	var parts, unknown []string
	seen := map[string]bool{}
	known := 0
	over := 0
	for _, name := range names {
		if seen[name] {
			continue
		}
		seen[name] = true
		doc, ok := componentDocs[name]
		switch {
		case !ok:
			unknown = append(unknown, name)
		case known == MaxComponentDocs:
			over++
		default:
			known++
			parts = append(parts, doc)
		}
	}
	if len(unknown) > 0 {
		parts = append(parts, fmt.Sprintf("Not in the catalog: %s. Components: %s.", strings.Join(unknown, ", "), strings.Join(ComponentNames(), ", ")))
	}
	if over > 0 {
		parts = append(parts, fmt.Sprintf("Only %d components are returned at a time; ask again for the other %d.", MaxComponentDocs, over))
	}
	return strings.TrimSpace(strings.Join(parts, "\n"))
}
