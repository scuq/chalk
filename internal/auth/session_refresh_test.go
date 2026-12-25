package auth_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/scuq/chalk/internal/auth"
	"github.com/scuq/chalk/internal/store"
)

// 158-1: a session in use sets its cookie again, at most one time in each
// 24-hour window from the sign-in. This test needs CHALK_TEST_DATABASE_URL.
func TestSessionCookieRefreshesOncePerWindow(t *testing.T) {
	e := setupStepUpEnv(t)
	c := context.Background()

	me := func() *http.Cookie {
		t.Helper()
		resp, err := e.client.Get(e.srv.URL + "/api/auth/me")
		if err != nil {
			t.Fatalf("GET /api/auth/me: %v", err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("/api/auth/me = %d", resp.StatusCode)
		}
		for _, ck := range resp.Cookies() {
			if ck.Name == auth.CookieName {
				return ck
			}
		}
		return nil
	}

	if ck := me(); ck != nil {
		t.Errorf("request in the sign-in window sent the cookie again: %+v", ck)
	}

	// Move the session into its second window. The sign-in was 25 hours
	// ago and the last use was 24.5 hours ago.
	if _, err := e.pool.Exec(c,
		`UPDATE sessions s
		    SET created_at   = now() - interval '25 hours',
		        last_used_at = now() - interval '24 hours 30 minutes'
		   FROM users u
		  WHERE s.user_id = u.id AND u.username = $1`, e.username); err != nil {
		t.Fatalf("backdate session: %v", err)
	}

	ck := me()
	if ck == nil {
		t.Fatal("first request in a new window did not send the cookie again")
	}
	wantMin := int((store.SessionTTL - time.Hour).Seconds())
	if ck.MaxAge < wantMin {
		t.Errorf("refreshed cookie Max-Age = %d, want at least %d", ck.MaxAge, wantMin)
	}

	if ck := me(); ck != nil {
		t.Errorf("second request in the same window sent the cookie again: %+v", ck)
	}
}
