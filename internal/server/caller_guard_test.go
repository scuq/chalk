package server

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// 142-5: a handler takes the caller from connUser and never from the device id,
// which the client only claims. The test reads the source, because a handler
// with the old lookup works in every other test. A new entry in a list below
// needs a reason why it does not decide who the caller is.
func TestCallerIsNeverTakenFromTheDevice(t *testing.T) {
	lookups := map[string]int{
		"ServeHTTP":       1, // no session, only in a test without a store session
		"handleSetAvatar": 1, // the uploader of an attachment
	}
	queries := map[string]int{
		"lookupUserForDevice": 1,
		"ServeHTTP":           2, // last_seen and status, after the owner check of the hello
		"handlePresenceEvent": 1, // the subscribers of a presence event
	}
	gotLookups, gotQueries := scan(t, sources(t))
	compare(t, "lookupUserForDevice calls", gotLookups, lookups)
	compare(t, "device queries", gotQueries, queries)
}

// The guard must see what it forbids.
func TestCallerGuardSeesAViolation(t *testing.T) {
	src := map[string]string{"x.go": "package server\nfunc (h *WSHandler) handleX() {\n" +
		"u := h.lookupUserForDevice(ctx, d)\nh.store.Pool.QueryRow(ctx, `SELECT u.id\n FROM users u JOIN devices d ON d.user_id = u.id`)\n_ = u }\n"}
	l, q := scan(t, src)
	if l["handleX"] != 1 || q["handleX"] != 1 {
		t.Fatalf("lookups %v queries %v", l, q)
	}
}

func sources(t *testing.T) map[string]string {
	t.Helper()
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]string{}
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		out[f] = string(b)
	}
	if len(out) < 10 {
		t.Fatalf("only %d source files found", len(out))
	}
	return out
}

func scan(t *testing.T, src map[string]string) (lookups, queries map[string]int) {
	t.Helper()
	lookups, queries = map[string]int{}, map[string]int{}
	for name, text := range src {
		f, err := parser.ParseFile(token.NewFileSet(), name, text, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, d := range f.Decls {
			fn, ok := d.(*ast.FuncDecl)
			if !ok {
				continue
			}
			ast.Inspect(fn, func(n ast.Node) bool {
				switch v := n.(type) {
				case *ast.SelectorExpr:
					if v.Sel.Name == "lookupUserForDevice" {
						lookups[fn.Name.Name]++
					}
				case *ast.BasicLit:
					sql := " " + strings.ToLower(strings.Join(strings.Fields(v.Value), " ")) + " "
					if v.Kind == token.STRING && (strings.Contains(sql, " from devices ") || strings.Contains(sql, " join devices ")) ||
						v.Kind == token.STRING && strings.Contains(sql, "`select user_id from devices ") {
						queries[fn.Name.Name]++
					}
				}
				return true
			})
		}
	}
	return lookups, queries
}

func compare(t *testing.T, what string, got, allowed map[string]int) {
	t.Helper()
	for fn, n := range got {
		if n > allowed[fn] {
			t.Errorf("%s: %s has %d, allowed %d. Use connUser(conn) for the caller.", what, fn, n, allowed[fn])
		}
	}
	for fn, n := range allowed {
		if got[fn] < n {
			t.Errorf("%s: the list allows %d in %s, but it has %d. Correct the list.", what, n, fn, got[fn])
		}
	}
}
