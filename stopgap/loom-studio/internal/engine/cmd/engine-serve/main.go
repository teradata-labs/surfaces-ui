// engine-serve is a test program: it opens a temporary database, runs the
// statements of a JSON file, and serves the engine's Connect services on
// 127.0.0.1 over HTTP/1.1, for Surfaces UI's conformance suite. It allows any
// origin, which nothing but a test should.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"

	"github.com/teradata-labs/loom-studio/internal/engine"
)

func main() {
	port := flag.Int("port", 0, "port to listen on; 0 picks a free one")
	fixture := flag.String("fixture", "", "a JSON file holding an array of SQL statements to run first")
	flag.Parse()
	if err := run(*port, *fixture); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(port int, fixture string) error {
	dir, err := os.MkdirTemp("", "engine-serve-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	db, err := engine.Open(filepath.Join(dir, "app.duckdb"))
	if err != nil {
		return err
	}
	defer db.Close()

	if fixture != "" {
		raw, err := os.ReadFile(fixture)
		if err != nil {
			return err
		}
		var statements []string
		if err := json.Unmarshal(raw, &statements); err != nil {
			return fmt.Errorf("the fixture must be a JSON array of SQL statements: %w", err)
		}
		// One statement at a time: a value in the fixture holds a semicolon.
		for i, statement := range statements {
			if _, err := db.Change(context.Background(), statement); err != nil {
				return fmt.Errorf("fixture statement %d failed: %w", i+1, err)
			}
		}
	}

	mux := http.NewServeMux()
	for _, mount := range db.Handlers() {
		mux.Handle(mount.Path, mount.Handler)
	}
	listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		return err
	}
	server := &http.Server{Handler: cors(mux)}
	// The test that started this program reads the address from the first line.
	fmt.Printf("listening on http://%s\n", listener.Addr().String())

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-stop
		_ = server.Close()
	}()
	if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
		return err
	}
	return nil
}

// cors lets a page on any origin call the services. For this test program only.
func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Set("Access-Control-Allow-Origin", "*")
		header.Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
		header.Set("Access-Control-Allow-Headers", "*")
		header.Set("Access-Control-Expose-Headers", "*")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
