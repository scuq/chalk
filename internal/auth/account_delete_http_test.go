package auth_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"sync"
	"testing"

	"github.com/google/uuid"

	"github.com/scuq/chalk/internal/auth"
	"github.com/scuq/chalk/internal/store"
)

// A recordingKicker records the user ids that CloseConnsForUser receives.
type recordingKicker struct {
	mu    sync.Mutex
	users []string
}

func (k *recordingKicker) CloseConnsForUser(userID string, _ error) {
	k.mu.Lock()
	defer k.mu.Unlock()
	k.users = append(k.users, userID)
}

// deleteAccount sends DELETE /api/auth/account with body as JSON and returns
// the response. The caller closes the body.
func (e *stepUpEnv) deleteAccount(t *testing.T, body any) *http.Response {
	t.Helper()
	b, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	req, err := http.NewRequest(http.MethodDelete, e.srv.URL+"/api/auth/account", bytes.NewReader(b))
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := e.client.Do(req)
	if err != nil {
		t.Fatalf("DELETE /api/auth/account: %v", err)
	}
	return resp
}

// 161-2: DELETE /api/auth/account.
//
// Four requests must fail and must not announce or kick anything: a wrong
// confirm_username, no password proof, no TOTP code, and an unknown JSON
// field. Then a correct request must answer 204 and clear the session
// cookie. It must delete the user row, call OnAccountDeleted once, and call
// the kicker once. The old cookie then gets 401 from /api/auth/me.
//
// Requires CHALK_TEST_DATABASE_URL like the other end-to-end tests.
func TestDeleteAccount(t *testing.T) {
	kick := &recordingKicker{}
	var mu sync.Mutex
	var announced []store.AccountDeletion
	env := setupStepUpEnvWith(t, func(d *auth.HTTPDeps) {
		d.Kicker = kick
		d.OnAccountDeleted = func(ad store.AccountDeletion) {
			mu.Lock()
			defer mu.Unlock()
			announced = append(announced, ad)
		}
	})
	ctx := context.Background()
	var userID uuid.UUID
	if err := env.pool.QueryRow(ctx,
		`SELECT id FROM users WHERE username = $1`, env.username).Scan(&userID); err != nil {
		t.Fatalf("lookup user: %v", err)
	}
	u, _ := url.Parse(env.srv.URL)
	cookies := env.client.Jar.Cookies(u)
	if len(cookies) == 0 {
		t.Fatal("no session cookie after signup")
	}

	for _, tc := range []struct {
		name     string
		body     map[string]any
		status   int
		wantCode string
	}{
		{"wrong confirmation", map[string]any{
			"confirm_username": "someone-else", "auth_proof_b64": env.proofB64, "totp_code": env.liveCode(0),
		}, http.StatusBadRequest, "confirm_mismatch"},
		{"no password proof", map[string]any{
			"confirm_username": env.username,
		}, http.StatusUnauthorized, "invalid_credentials"},
		{"no totp code", map[string]any{
			"confirm_username": env.username, "auth_proof_b64": env.proofB64,
		}, http.StatusUnauthorized, "totp_required"},
		{"unknown field", map[string]any{
			"confirm_username": env.username, "auth_proof_b64": env.proofB64, "totp_code": env.liveCode(0), "force": true,
		}, http.StatusBadRequest, "bad_json"},
	} {
		status, code := errCodeOf(t, env.deleteAccount(t, tc.body))
		if status != tc.status || code != tc.wantCode {
			t.Fatalf("%s: got %d %q, want %d %q", tc.name, status, code, tc.status, tc.wantCode)
		}
	}
	if len(announced) != 0 || len(kick.users) != 0 {
		t.Fatal("a refused request announced or kicked")
	}

	resp := env.deleteAccount(t, map[string]any{
		"confirm_username": env.username, "auth_proof_b64": env.proofB64, "totp_code": env.liveCode(1),
	})
	resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("delete = %d, want 204", resp.StatusCode)
	}
	cleared := false
	for _, c := range resp.Cookies() {
		if c.Name == auth.CookieName && c.MaxAge < 0 {
			cleared = true
		}
	}
	if !cleared {
		t.Fatal("the response does not clear the session cookie")
	}

	var n int
	if err := env.pool.QueryRow(ctx, `SELECT count(*) FROM users WHERE id = $1`, userID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("user row count = %d (err %v), want 0", n, err)
	}
	if len(announced) != 1 || announced[0].UserID != userID {
		t.Fatalf("announced = %+v, want one deletion of %s", announced, userID)
	}
	if len(kick.users) != 1 || kick.users[0] != userID.String() {
		t.Fatalf("kicked = %v, want [%s]", kick.users, userID)
	}

	req, _ := http.NewRequest(http.MethodGet, env.srv.URL+"/api/auth/me", nil)
	for _, c := range cookies {
		req.AddCookie(c)
	}
	me, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("GET /api/auth/me: %v", err)
	}
	me.Body.Close()
	if me.StatusCode != http.StatusUnauthorized {
		t.Fatalf("old session after delete: GET /api/auth/me = %d, want 401", me.StatusCode)
	}
}

// 161-2: DELETE /api/auth/account on a review instance.
//
// In review mode the deletion takes the password proof alone. A request with
// no proof and a request with a wrong proof must answer 401
// invalid_credentials, delete nothing, and announce nothing. A request with
// the correct proof and no TOTP code must answer 204, delete the user row,
// and call OnAccountDeleted once.
//
// Requires CHALK_TEST_DATABASE_URL like the other end-to-end tests.
func TestDeleteAccountReviewMode(t *testing.T) {
	var announced int
	env := setupStepUpEnvWith(t, func(d *auth.HTTPDeps) {
		d.ReviewMode = true
		d.OnAccountDeleted = func(store.AccountDeletion) { announced++ }
	})

	status, code := errCodeOf(t, env.deleteAccount(t, map[string]any{
		"confirm_username": env.username,
	}))
	if status != http.StatusUnauthorized || code != "invalid_credentials" {
		t.Fatalf("no password proof: got %d %q, want 401 invalid_credentials", status, code)
	}
	status, code = errCodeOf(t, env.deleteAccount(t, map[string]any{
		"confirm_username": env.username,
		"auth_proof_b64":   "AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyA=",
	}))
	if status != http.StatusUnauthorized || code != "invalid_credentials" {
		t.Fatalf("wrong password proof: got %d %q, want 401 invalid_credentials", status, code)
	}
	if announced != 0 {
		t.Fatal("a refused request announced a deletion")
	}

	resp := env.deleteAccount(t, map[string]any{
		"confirm_username": env.username,
		"auth_proof_b64":   env.proofB64,
	})
	resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("delete with the password alone in review mode = %d, want 204", resp.StatusCode)
	}
	var n int
	if err := env.pool.QueryRow(context.Background(),
		`SELECT count(*) FROM users WHERE username = $1`, env.username).Scan(&n); err != nil || n != 0 {
		t.Fatalf("user row count = %d (err %v), want 0", n, err)
	}
	if announced != 1 {
		t.Fatalf("announced %d times, want 1", announced)
	}
}
