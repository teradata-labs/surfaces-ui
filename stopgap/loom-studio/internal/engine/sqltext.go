package engine

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// The kinds of token the lexer tells apart. It reads SQL the way DuckDB does
// closely enough to find statement ends, names and strings; it is not a parser.
type tokenKind int

const (
	tokWord   tokenKind = iota // a bare word: a keyword or an unquoted name
	tokQuoted                  // a name in double quotes; val is the name
	tokString                  // text in single quotes or dollar quotes; val is the text
	tokNumber
	tokParam // ? or $1
	tokPunct // one character of anything else
)

type token struct {
	kind tokenKind
	// text is the token as written.
	text string
	// val is the name or the text without its quotes; for a word, text in lower case.
	val      string
	pos, end int
}

func (t token) isWord(word string) bool { return t.kind == tokWord && t.val == word }
func (t token) isPunct(p string) bool   { return t.kind == tokPunct && t.text == p }

// isName is true for a token that can name a table, column or function.
func (t token) isName() bool { return t.kind == tokWord || t.kind == tokQuoted }

func isWordStart(r rune) bool { return r == '_' || unicode.IsLetter(r) }
func isWordPart(r rune) bool {
	return r == '_' || r == '$' || unicode.IsLetter(r) || unicode.IsDigit(r)
}

// lex splits SQL into tokens, leaving comments and white space out. Text that
// never closes (a string or comment with no end) runs to the end of the input.
func lex(sql string) []token {
	var out []token
	i := 0
	n := len(sql)
	for i < n {
		c := sql[i]
		switch {
		case c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == '\v':
			i++
		case c == '-' && i+1 < n && sql[i+1] == '-':
			end := strings.IndexByte(sql[i:], '\n')
			if end < 0 {
				i = n
			} else {
				i += end
			}
		case c == '/' && i+1 < n && sql[i+1] == '*':
			end := strings.Index(sql[i+2:], "*/")
			if end < 0 {
				i = n
			} else {
				i += end + 4
			}
		case c == '\'' || c == '"':
			j := i + 1
			var val strings.Builder
			for j < n {
				if sql[j] == c {
					if j+1 < n && sql[j+1] == c {
						val.WriteByte(c)
						j += 2
						continue
					}
					break
				}
				val.WriteByte(sql[j])
				j++
			}
			end := min(j+1, n)
			kind := tokString
			if c == '"' {
				kind = tokQuoted
			}
			out = append(out, token{kind: kind, text: sql[i:end], val: val.String(), pos: i, end: end})
			i = end
		case c == '$':
			// $1 is a parameter; $$text$$ and $tag$text$tag$ are strings.
			j := i + 1
			for j < n && sql[j] >= '0' && sql[j] <= '9' {
				j++
			}
			if j > i+1 && (j >= n || sql[j] != '$') {
				out = append(out, token{kind: tokParam, text: sql[i:j], val: sql[i:j], pos: i, end: j})
				i = j
				continue
			}
			j = i + 1
			for j < n && (sql[j] == '_' || sql[j] >= 'a' && sql[j] <= 'z' || sql[j] >= 'A' && sql[j] <= 'Z' || sql[j] >= '0' && sql[j] <= '9') {
				j++
			}
			if j < n && sql[j] == '$' {
				tag := sql[i : j+1]
				close := strings.Index(sql[j+1:], tag)
				end := n
				val := sql[j+1:]
				if close >= 0 {
					val = sql[j+1 : j+1+close]
					end = j + 1 + close + len(tag)
				}
				out = append(out, token{kind: tokString, text: sql[i:end], val: val, pos: i, end: end})
				i = end
				continue
			}
			out = append(out, token{kind: tokPunct, text: "$", val: "$", pos: i, end: i + 1})
			i++
		case c == '?':
			out = append(out, token{kind: tokParam, text: "?", val: "?", pos: i, end: i + 1})
			i++
		case c >= '0' && c <= '9':
			j := i + 1
			for j < n && (sql[j] >= '0' && sql[j] <= '9' || sql[j] == '.' || sql[j] == '_' || sql[j] >= 'a' && sql[j] <= 'z' || sql[j] >= 'A' && sql[j] <= 'Z') {
				j++
			}
			out = append(out, token{kind: tokNumber, text: sql[i:j], val: sql[i:j], pos: i, end: j})
			i = j
		default:
			r, size := utf8.DecodeRuneInString(sql[i:])
			if isWordStart(r) {
				j := i + size
				for j < n {
					next, w := utf8.DecodeRuneInString(sql[j:])
					if !isWordPart(next) {
						break
					}
					j += w
				}
				word := sql[i:j]
				// E'...' is a string in which a backslash escapes the next character.
				if (word == "e" || word == "E") && j < n && sql[j] == '\'' {
					k := j + 1
					var val strings.Builder
					for k < n {
						if sql[k] == '\\' && k+1 < n {
							val.WriteByte(sql[k+1])
							k += 2
							continue
						}
						if sql[k] == '\'' {
							if k+1 < n && sql[k+1] == '\'' {
								val.WriteByte('\'')
								k += 2
								continue
							}
							break
						}
						val.WriteByte(sql[k])
						k++
					}
					end := min(k+1, n)
					out = append(out, token{kind: tokString, text: sql[i:end], val: val.String(), pos: i, end: end})
					i = end
					continue
				}
				out = append(out, token{kind: tokWord, text: word, val: strings.ToLower(word), pos: i, end: j})
				i = j
				continue
			}
			out = append(out, token{kind: tokPunct, text: sql[i : i+size], val: sql[i : i+size], pos: i, end: i + size})
			i += size
		}
	}
	return out
}

// trimStatement removes white space, comments and semicolons after the last
// statement, and white space before the first.
func trimStatement(sql string) string {
	tokens := lex(sql)
	for len(tokens) > 0 && tokens[len(tokens)-1].isPunct(";") {
		tokens = tokens[:len(tokens)-1]
	}
	if len(tokens) == 0 {
		return ""
	}
	return strings.TrimSpace(sql[:tokens[len(tokens)-1].end])
}

// splitStatements cuts SQL at the semicolons that end statements. Each part
// comes with its tokens; empty statements are left out.
func splitStatements(sql string) []statementText {
	var out []statementText
	var current []token
	flush := func() {
		if len(current) > 0 {
			out = append(out, statementText{sql: sql[current[0].pos:current[len(current)-1].end], tokens: current})
		}
		current = nil
	}
	for _, t := range lex(sql) {
		if t.isPunct(";") {
			flush()
			continue
		}
		current = append(current, t)
	}
	flush()
	return out
}

type statementText struct {
	sql    string
	tokens []token
}

// hasNumberedParams reports whether the SQL names its parameters $1, $2, ...
func hasNumberedParams(tokens []token) bool {
	for _, t := range tokens {
		if t.kind == tokParam && t.text != "?" {
			return true
		}
	}
	return false
}

// lineAndColumn is the 1-based line and column of a byte offset.
func lineAndColumn(text string, offset int) (line, column uint32) {
	if offset < 0 {
		return 0, 0
	}
	if offset > len(text) {
		offset = len(text)
	}
	before := text[:offset]
	line = uint32(strings.Count(before, "\n")) + 1
	last := strings.LastIndexByte(before, '\n')
	column = uint32(utf8.RuneCountInString(before[last+1:])) + 1
	return line, column
}

// quoteIdent writes a name in double quotes.
func quoteIdent(name string) string {
	return `"` + strings.ReplaceAll(name, `"`, `""`) + `"`
}

// quoteText writes text as a string literal.
func quoteText(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

// isPlainIdentifier is true for a name of letters, digits and underscores that does not start with a digit.
func isPlainIdentifier(name string) bool {
	if name == "" {
		return false
	}
	for i, r := range name {
		if r == '_' || r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || (i > 0 && r >= '0' && r <= '9') {
			continue
		}
		return false
	}
	return true
}
