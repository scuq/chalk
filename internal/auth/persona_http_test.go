package auth_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/cookiejar"
	"os"
	"testing"
	"time"

	virtualwebauthn "github.com/descope/virtualwebauthn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/scuq/chalk/internal/auth"
	"github.com/scuq/chalk/internal/store"
)

// 152-1: the allowlist is the whole validation. "" comes first, there are no
// duplicates, every entry fits the column CHECK, and nothing else passes.
func TestValidPersona(t *testing.T) {
	if len(auth.Personas) == 0 || auth.Personas[0] != "" {
		t.Fatalf("Personas must start with \"\" (default): %q", auth.Personas)
	}
	seen := map[string]bool{}
	for _, f := range auth.Personas {
		if seen[f] {
			t.Errorf("duplicate persona %q", f)
		}
		seen[f] = true
		if len(f) > 24 {
			t.Errorf("persona %q longer than the column allows", f)
		}
		if !auth.ValidPersona(f) {
			t.Errorf("ValidPersona(%q) = false for a listed persona", f)
		}
	}
	for _, bad := range []string{"AGENT-MALE", "agent-male ", "ninja", "<b>", "default"} {
		if auth.ValidPersona(bad) {
			t.Errorf("ValidPersona(%q) = true", bad)
		}
	}
}

// putPersona sends PUT /api/auth/persona with the client's cookies and
// returns the status and decoded body (error body on a 4xx).
func putPersona(t *testing.T, client *http.Client, baseURL, persona string) (int, string, string) {
	t.Helper()
	body, _ := json.Marshal(map[string]any{"persona": persona})
	req, err := http.NewRequest(http.MethodPut, baseURL+"/api/auth/persona", bytes.NewReader(body))
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		t.Fatalf("PUT persona: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		eb, _ := decodeError(resp.Body)
		return resp.StatusCode, eb.Error.Code, ""
	}
	var out struct {
		Persona string `json:"persona"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		t.Fatalf("decode persona response: %v", err)
	}
	return resp.StatusCode, "", out.Persona
}

func mePersona(t *testing.T, client *http.Client, baseURL string) string {
	t.Helper()
	resp, err := client.Get(baseURL + "/api/auth/me")
	if err != nil {
		t.Fatalf("me GET: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("/me status = %d", resp.StatusCode)
	}
	var out struct {
		Persona string `json:"persona"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		t.Fatalf("decode me: %v", err)
	}
	return out.Persona
}

// TestPersonaEndToEnd checks that a user sets a persona and sees it on /me,
// and that a second account sees it on the directory. The server refuses
// junk, and "" resets the persona.
func TestPersonaEndToEnd(t *testing.T) {
	dbURL := os.Getenv("CHALK_TEST_DATABASE_URL")
	if dbURL == "" {
		t.Skip("CHALK_TEST_DATABASE_URL not set; skipping integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		t.Fatalf("pgxpool.New: %v", err)
	}
	defer pool.Close()
	st := &store.Store{Pool: pool}

	const wearer = "pstestwearer"
	const viewer = "pstestviewer"
	cleanup := func() {
		_, _ = pool.Exec(ctx, `DELETE FROM users WHERE username IN ($1, $2)`, wearer, viewer)
	}
	cleanup()
	defer cleanup()

	t.Setenv("CHALK_OPEN_REGISTRATION", "1")
	srv, deps, mux := setupTestServerWithStore(t, st)
	defer srv.Close()
	if err := deps.MountUserLookup(mux); err != nil {
		t.Fatalf("MountUserLookup: %v", err)
	}

	newClient := func(username string) *http.Client {
		jar, _ := cookiejar.New(nil)
		client := &http.Client{Jar: jar}
		rp := virtualwebauthn.RelyingParty{Name: testRPName, ID: testRPID, Origin: srv.URL}
		vAuth := virtualwebauthn.NewAuthenticator()
		vCred := virtualwebauthn.NewCredential(virtualwebauthn.KeyTypeEC2)
		registerUser(t, client, srv.URL, rp, vAuth, vCred, username)
		return client
	}
	wearerClient := newClient(wearer)
	viewerClient := newClient(viewer)

	// No session: refused before the body is read.
	if status, code, _ := putPersona(t, &http.Client{}, srv.URL, "agent-cat"); status != http.StatusUnauthorized {
		t.Errorf("anonymous PUT: status = %d (%s), want 401", status, code)
	}

	// Fresh account: the default persona.
	if got := mePersona(t, wearerClient, srv.URL); got != "" {
		t.Errorf("fresh /me persona = %q, want empty", got)
	}

	// Junk is refused and changes nothing.
	if status, code, _ := putPersona(t, wearerClient, srv.URL, "ninja"); status != http.StatusBadRequest || code != "bad_persona" {
		t.Errorf("junk PUT: status = %d code = %q, want 400 bad_persona", status, code)
	}

	// A real persona sticks, and /me says so.
	if status, _, got := putPersona(t, wearerClient, srv.URL, "agent-cat"); status != http.StatusOK || got != "agent-cat" {
		t.Fatalf("PUT agent-cat: status = %d body = %q", status, got)
	}
	if got := mePersona(t, wearerClient, srv.URL); got != "agent-cat" {
		t.Errorf("/me persona = %q, want agent-cat", got)
	}

	// The viewer's directory carries it.
	dirResp, err := viewerClient.Get(srv.URL + "/api/users/directory")
	if err != nil {
		t.Fatalf("directory GET: %v", err)
	}
	defer dirResp.Body.Close()
	if dirResp.StatusCode != http.StatusOK {
		t.Fatalf("directory status = %d", dirResp.StatusCode)
	}
	var dir struct {
		Users []struct {
			Username string `json:"username"`
			Persona  string `json:"persona"`
		} `json:"users"`
	}
	if err := json.NewDecoder(dirResp.Body).Decode(&dir); err != nil {
		t.Fatalf("decode directory: %v", err)
	}
	found := false
	for _, u := range dir.Users {
		if u.Username == wearer {
			found = true
			if u.Persona != "agent-cat" {
				t.Errorf("directory persona for %s = %q, want agent-cat", wearer, u.Persona)
			}
		}
	}
	if !found {
		t.Errorf("directory does not list %s", wearer)
	}

	// Empty resets to the default.
	if status, _, got := putPersona(t, wearerClient, srv.URL, ""); status != http.StatusOK || got != "" {
		t.Fatalf("PUT clear: status = %d body = %q", status, got)
	}
	if got := mePersona(t, wearerClient, srv.URL); got != "" {
		t.Errorf("/me persona after clear = %q, want empty", got)
	}
}
