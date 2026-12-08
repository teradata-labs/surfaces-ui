package engine

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"strings"

	"connectrpc.com/connect"

	surfacesv1 "github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1"
)

// The codes of QueryErrorDetail.code in the contract, and the two the
// TypeScript server adds (INVALID_VIEW, UNSUPPORTED, UNKNOWN_TABLE).
const (
	CodeSyntax             = "SYNTAX"
	CodeNotReadOnly        = "NOT_READ_ONLY"
	CodeMultipleStatements = "MULTIPLE_STATEMENTS"
	CodeUnknownColumn      = "UNKNOWN_COLUMN"
	CodeUnknownTable       = "UNKNOWN_TABLE"
	CodePermission         = "PERMISSION"
	CodeCancelled          = "CANCELLED"
	CodeEngine             = "ENGINE"
	CodeInvalidView        = "INVALID_VIEW"
	CodeUnsupported        = "UNSUPPORTED"
)

// QueryError is a failure a person can act on: a stable code and a plain sentence.
type QueryError struct {
	Code    string
	Message string
	// EngineCode is DuckDB's own name for the error, when it gave one.
	EngineCode string
	// Position is the byte offset in the SQL that failed, or -1 when unknown.
	Position int
	// Line and Column are the 1-based place in the SQL the person wrote; 0 when unknown.
	Line, Column uint32
}

func (e *QueryError) Error() string { return e.Message }

func newQueryError(code, message string) *QueryError {
	return &QueryError{Code: code, Message: message, Position: -1}
}

// duckError is what DuckDB reports when errors_as_json is on.
type duckError struct {
	Type     string `json:"exception_type"`
	Message  string `json:"exception_message"`
	Position string `json:"position"`
	Subtype  string `json:"error_subtype"`
}

var errorPrefixes = []string{"Binder Error", "Catalog Error", "Parser Error", "Conversion Error", "Invalid Input Error", "IO Error", "Permission Error", "Not implemented Error", "Constraint Error", "TransactionContext Error", "Dependency Error"}

// engineError turns whatever the driver returned into a QueryError. shift is
// the length of anything this package put in front of the caller's SQL.
func engineError(ctx context.Context, err error, shift int) error {
	if err == nil {
		return nil
	}
	var known *QueryError
	if errors.As(err, &known) {
		return known
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) || (ctx != nil && ctx.Err() != nil) {
		return newQueryError(CodeCancelled, "The query was cancelled.")
	}
	raw := err.Error()
	var parsed *duckError
	if start := strings.IndexByte(raw, '{'); start >= 0 {
		var candidate duckError
		if json.Unmarshal([]byte(raw[start:]), &candidate) == nil && (candidate.Type != "" || candidate.Message != "") {
			parsed = &candidate
		}
	}
	if parsed == nil {
		clean := raw
		at := -1
		for _, prefix := range errorPrefixes {
			if i := strings.Index(raw, prefix); i >= 0 && (at < 0 || i < at) {
				at = i
			}
		}
		if at >= 0 {
			clean = raw[at:]
		}
		first := strings.TrimSpace(strings.SplitN(clean, "\n", 2)[0])
		if first == "" {
			first = "The query failed."
		}
		code := CodeEngine
		if strings.HasPrefix(clean, "Catalog Error") {
			code = CodeUnknownTable
		}
		if strings.Contains(raw, "INTERRUPT") {
			return newQueryError(CodeCancelled, "The query was cancelled.")
		}
		return newQueryError(code, first)
	}
	if parsed.Type == "Interrupt" || strings.EqualFold(parsed.Type, "INTERRUPT") {
		return newQueryError(CodeCancelled, "The query was cancelled.")
	}
	code := CodeEngine
	switch {
	case parsed.Type == "Parser":
		code = CodeSyntax
	case parsed.Type == "Catalog":
		code = CodeUnknownTable
	case parsed.Subtype == "COLUMN_NOT_FOUND":
		code = CodeUnknownColumn
	case parsed.Type == "Permission":
		code = CodePermission
	}
	// The first line says what is wrong; later lines are suggestions, kept after it.
	var lines []string
	for _, line := range strings.Split(parsed.Message, "\n") {
		if line = strings.TrimSpace(line); line != "" {
			lines = append(lines, line)
		}
	}
	message := strings.Join(lines, " ")
	if parsed.Type != "" {
		message = parsed.Type + " error: " + message
	}
	if message == "" {
		message = "The query failed."
	}
	out := &QueryError{Code: code, Message: message, EngineCode: parsed.Subtype, Position: -1}
	if parsed.Position != "" {
		if n, convErr := strconv.Atoi(parsed.Position); convErr == nil && n-shift >= 0 {
			out.Position = n - shift
		}
	}
	return out
}

// connectError is the Connect error for a failure, carrying a QueryErrorDetail
// the client reads the code and the place from.
func connectError(err error) error {
	if err == nil {
		return nil
	}
	var already *connect.Error
	if errors.As(err, &already) {
		return already
	}
	var failure *QueryError
	if !errors.As(err, &failure) {
		if errors.Is(err, context.Canceled) {
			failure = newQueryError(CodeCancelled, "The query was cancelled.")
		} else {
			// Unknown failures are not echoed to the client; they may hold paths or internals.
			return connect.NewError(connect.CodeInternal, errors.New("The server hit an unexpected error."))
		}
	}
	code := connect.CodeInvalidArgument
	switch failure.Code {
	case CodeCancelled:
		code = connect.CodeCanceled
	case CodeUnsupported:
		code = connect.CodeUnimplemented
	case CodeUnknownTable:
		code = connect.CodeNotFound
	}
	out := connect.NewError(code, errors.New(failure.Message))
	detail, detailErr := connect.NewErrorDetail(&surfacesv1.QueryErrorDetail{
		Code:       failure.Code,
		Message:    failure.Message,
		Line:       failure.Line,
		Column:     failure.Column,
		EngineCode: failure.EngineCode,
	})
	if detailErr == nil {
		out.AddDetail(detail)
	}
	return out
}
