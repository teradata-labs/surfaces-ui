// Package operations is how a page of an app changes rows: a project's
// operations, each a named change with declared arguments and the statements
// it runs. A page names an operation and sends values; it never sends SQL or
// a table. The agent defines operations; only a person at an app runs one.
package operations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/teradata-labs/loom-studio/internal/project"
	"github.com/teradata-labs/loom-studio/internal/studio"
)

// The most operations a project has, arguments an operation takes and statements it runs.
const (
	MaxOperations = 60
	MaxArgs       = 40
	MaxStatements = 8
)

// Values every statement may use beside the operation's own arguments.
const (
	// ValueActor is who ran the operation: the name they signed in with, or the person at the computer.
	ValueActor = "actor"
	// ValueNow is when it ran, in UTC.
	ValueNow = "now"
	// ValueNewID is an id made for this run. An operation that uses it answers with it as `id`.
	ValueNewID = "new_id"
)

var builtIn = map[string]bool{ValueActor: true, ValueNow: true, ValueNewID: true}

// Field is one argument: a value a form asks for, checked before anything runs.
type Field struct {
	// Name is how statements refer to it, as :name.
	Name  string `json:"name"`
	Label string `json:"label"`
	// Type is text, number, integer, boolean, date, datetime or choice.
	Type     string   `json:"type"`
	Required bool     `json:"required,omitempty"`
	Options  []string `json:"options,omitempty"`
	Min      *float64 `json:"min,omitempty"`
	Max      *float64 `json:"max,omitempty"`
	// MaxLength and Pattern are for text.
	MaxLength *uint32 `json:"maxLength,omitempty"`
	Pattern   string  `json:"pattern,omitempty"`
	Help      string  `json:"help,omitempty"`
}

// Definition is one operation.
type Definition struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	// Description says what it does, for the person asked to approve it.
	Description string `json:"description,omitempty"`
	// Effect is create, update or delete.
	Effect string `json:"effect"`
	// Table is what it changes, shown to people.
	Table string  `json:"table"`
	Args  []Field `json:"args"`
	// Statements are INSERT, UPDATE or DELETE statements, run in one transaction. A value is written :name.
	Statements []string `json:"statements"`
	// Risk is low (runs on a press), high (a person approves each run) or irreversible (they also type a word).
	// Empty is low for a create or an update and high for a delete.
	Risk string `json:"risk,omitempty"`
	// ReasonRequired makes the person who approves say why.
	ReasonRequired bool `json:"reasonRequired,omitempty"`
}

// NeedsApproval reports whether each run waits for a person's yes.
func (d Definition) NeedsApproval() bool { return d.risk() != "low" }

func (d Definition) risk() string {
	if d.Risk != "" {
		return d.Risk
	}
	if d.Effect == "delete" {
		return "high"
	}
	return "low"
}

type file struct {
	Operations []Definition `json:"operations"`
}

// Read returns a project's operations.
func Read(dir string) ([]Definition, error) {
	raw, err := os.ReadFile(filepath.Join(dir, project.OperationsFile))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var f file
	if err := json.Unmarshal(raw, &f); err != nil {
		return nil, fmt.Errorf("%s cannot be read: %w", project.OperationsFile, err)
	}
	return f.Operations, nil
}

// Write replaces a project's operations. They are checked first; with any problem nothing is written.
func Write(dir string, list []Definition) error {
	if problems := Problems(list); len(problems) > 0 {
		return &Invalid{Problems: problems}
	}
	if list == nil {
		list = []Definition{}
	}
	raw, err := json.MarshalIndent(file{Operations: list}, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "."+project.OperationsFile+".*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(append(raw, '\n')); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), filepath.Join(dir, project.OperationsFile))
}

// Invalid is why operations were not kept.
type Invalid struct{ Problems []string }

func (e *Invalid) Error() string {
	return "the operations were not kept:\n- " + strings.Join(e.Problems, "\n- ")
}

var (
	idPattern   = regexp.MustCompile(`^[a-z][a-z0-9-]{0,62}$`)
	namePattern = regexp.MustCompile(`^[a-z][a-z0-9_]{0,62}$`)
	fieldTypes  = map[string]bool{"text": true, "number": true, "integer": true, "boolean": true, "date": true, "datetime": true, "choice": true}
	effectVerbs = map[string]string{"create": "insert", "update": "update", "delete": "delete"}
)

// Problems is everything wrong with a set of operations, in plain words; empty when they can be kept.
func Problems(list []Definition) []string {
	var out []string
	if len(list) > MaxOperations {
		out = append(out, fmt.Sprintf("there are %d operations; a project has %d at most", len(list), MaxOperations))
	}
	seen := map[string]bool{}
	for i, d := range list {
		at := fmt.Sprintf("operation %d", i+1)
		if idPattern.MatchString(d.ID) {
			at = "operation " + d.ID
			if seen[d.ID] {
				out = append(out, at+": the id is used twice")
			}
			seen[d.ID] = true
		} else {
			out = append(out, at+": the id must be lower case letters, digits and hyphens, starting with a letter")
		}
		say := func(format string, a ...any) { out = append(out, at+": "+fmt.Sprintf(format, a...)) }
		if strings.TrimSpace(d.Title) == "" {
			say("it needs a title, which names the button a person presses")
		}
		if strings.TrimSpace(d.Table) == "" {
			say("it needs `table`: what it changes, shown to the person")
		}
		verb, ok := effectVerbs[d.Effect]
		if !ok {
			say("`effect` must be create, update or delete")
		}
		switch d.Risk {
		case "", "low", "high", "irreversible":
		default:
			say("`risk` must be low, high or irreversible")
		}
		if len(d.Args) > MaxArgs {
			say("it takes %d arguments; %d at most", len(d.Args), MaxArgs)
		}
		args := map[string]bool{}
		for _, f := range d.Args {
			switch {
			case !namePattern.MatchString(f.Name):
				say("the argument name %q must be lower case letters, digits and underscores, starting with a letter", f.Name)
				continue
			case builtIn[f.Name]:
				say("the argument name %q is taken: :%s is a value Studio fills in", f.Name, f.Name)
			case args[f.Name]:
				say("the argument %s is declared twice", f.Name)
			}
			args[f.Name] = true
			if strings.TrimSpace(f.Label) == "" {
				say("the argument %s needs a label", f.Name)
			}
			if !fieldTypes[f.Type] {
				say("the argument %s has the type %q; use text, number, integer, boolean, date, datetime or choice", f.Name, f.Type)
			}
			if f.Type == "choice" && len(f.Options) == 0 {
				say("the argument %s is a choice with no options", f.Name)
			}
			if f.Type != "choice" && len(f.Options) > 0 {
				say("the argument %s has options but is not a choice", f.Name)
			}
			if f.Min != nil && f.Max != nil && *f.Min > *f.Max {
				say("the argument %s has a least value above its greatest", f.Name)
			}
			if f.Pattern != "" {
				if _, err := regexp.Compile(f.Pattern); err != nil {
					say("the argument %s has a pattern that cannot be read: %v", f.Name, err)
				}
			}
		}
		if len(d.Statements) == 0 {
			say("it has no statements, so it would change nothing")
		}
		if len(d.Statements) > MaxStatements {
			say("it has %d statements; %d at most", len(d.Statements), MaxStatements)
		}
		used := map[string]bool{}
		matches := false
		for n, text := range d.Statements {
			bound, err := bind(text)
			if err != nil {
				say("statement %d: %v", n+1, err)
				continue
			}
			first := firstWord(bound.sql)
			if first != "insert" && first != "update" && first != "delete" {
				say("statement %d must be one INSERT, UPDATE or DELETE", n+1)
				continue
			}
			if first == verb {
				matches = true
			}
			for _, name := range bound.names {
				used[name] = true
				if !args[name] && !builtIn[name] {
					say("statement %d uses :%s, which is not an argument (nor :actor, :now or :new_id)", n+1, name)
				}
			}
			// A change with no condition would reach every row of the table.
			if first != "insert" && !bound.where {
				say("statement %d has no WHERE with a value in it: it would change every row", n+1)
			}
		}
		if ok && len(d.Statements) > 0 && !matches {
			say("it is a %s, and none of its statements is an %s", d.Effect, strings.ToUpper(verb))
		}
		for _, f := range d.Args {
			if namePattern.MatchString(f.Name) && !used[f.Name] {
				say("the argument %s is asked for and no statement uses it", f.Name)
			}
		}
	}
	return out
}

// bound is a statement with its :names turned into positions.
type bound struct {
	sql string
	// names are the distinct values it uses, in the order of their positions ($1 is names[0]).
	names []string
	// where reports a WHERE that is followed by at least one value.
	where bool
}

// bind turns each :name outside text, quoted names and comments into a position. `::` is a cast and is left alone.
func bind(text string) (*bound, error) {
	var b strings.Builder
	out := &bound{}
	position := map[string]int{}
	sawWhere := false
	word := func(i int) int {
		j := i
		for j < len(text) && (text[j] == '_' || text[j] >= 'a' && text[j] <= 'z' || text[j] >= 'A' && text[j] <= 'Z' || text[j] >= '0' && text[j] <= '9') {
			j++
		}
		return j
	}
	for i := 0; i < len(text); {
		c := text[i]
		switch {
		case c == '\'' || c == '"':
			j := i + 1
			for j < len(text) {
				if text[j] == c {
					if j+1 < len(text) && text[j+1] == c {
						j += 2
						continue
					}
					break
				}
				j++
			}
			if j >= len(text) {
				return nil, errors.New("a quote is not closed")
			}
			b.WriteString(text[i : j+1])
			i = j + 1
		case c == '-' && i+1 < len(text) && text[i+1] == '-':
			j := strings.IndexByte(text[i:], '\n')
			if j < 0 {
				j = len(text) - i
			}
			b.WriteByte(' ')
			i += j
		case c == '/' && i+1 < len(text) && text[i+1] == '*':
			j := strings.Index(text[i+2:], "*/")
			if j < 0 {
				return nil, errors.New("a comment is not closed")
			}
			b.WriteByte(' ')
			i += j + 4
		case c == '$' || c == '?':
			return nil, fmt.Errorf("write a value as :name, not %q", string(c))
		case c == ';':
			if strings.TrimSpace(text[i+1:]) != "" {
				return nil, errors.New("it holds more than one statement; give each its own entry")
			}
			i = len(text)
		case c == ':' && i+1 < len(text) && text[i+1] == ':':
			b.WriteString("::")
			i += 2
		case c == ':':
			j := word(i + 1)
			name := text[i+1 : j]
			if !namePattern.MatchString(name) {
				return nil, fmt.Errorf("%q is not a value name", ":"+name)
			}
			n, ok := position[name]
			if !ok {
				out.names = append(out.names, name)
				n = len(out.names)
				position[name] = n
			}
			fmt.Fprintf(&b, "$%d", n)
			if sawWhere {
				out.where = true
			}
			i = j
		case c == '_' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z':
			j := word(i)
			if strings.EqualFold(text[i:j], "where") {
				sawWhere = true
			}
			b.WriteString(text[i:j])
			i = j
		default:
			b.WriteByte(c)
			i++
		}
	}
	out.sql = strings.TrimSpace(b.String())
	if out.sql == "" {
		return nil, errors.New("it is empty")
	}
	return out, nil
}

func firstWord(sql string) string {
	fields := strings.Fields(sql)
	if len(fields) == 0 {
		return ""
	}
	return strings.ToLower(fields[0])
}

// Save checks a set of operations, tries their statements against the project's database without keeping
// any change, and keeps them as the project's operations. With any problem nothing is kept.
func Save(ctx context.Context, rt *studio.Runtime, id string, list []Definition) error {
	dir, err := rt.Store.Dir(id)
	if err != nil {
		return err
	}
	if problems := Problems(list); len(problems) > 0 {
		return &Invalid{Problems: problems}
	}
	p, err := rt.Project(id)
	if err != nil {
		return err
	}
	if problems := Try(ctx, p.DB, list); len(problems) > 0 {
		return &Invalid{Problems: problems}
	}
	if err := Write(dir, list); err != nil {
		return err
	}
	names := make([]string, len(list))
	for i, d := range list {
		names[i] = d.ID
	}
	summary := "The app can now run no operations"
	if len(names) > 0 {
		summary = "The app can now run: " + strings.Join(names, ", ")
	}
	rt.Audit(ctx, id, "operations.changed", "", summary, "")
	// Windows read the operations again and draw the app with them.
	rt.DataChanged(p, "operations changed")
	return nil
}
