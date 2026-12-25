package auth_test

// 162-1: the report routes against a real Postgres (skips without
// CHALK_TEST_DATABASE_URL).
//
// Seeds a channel with the test user and one other member, and a message of
// the other member. The test asserts these results for POST /api/reports:
// the refusals have the status and the error code of the route, and a valid
// report gives 201. A second report gives 409, and a non-member gets 404, the
// same as for an unknown message. For the admin routes it asserts that the
// list shows the reported user, the excerpt, and the channel name, that a
// normal user gets 403, and that an unknown status gives 400. A resolution
// gives 204, then 409, and an unknown id gives 404.

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestMessageReportFlow(t *testing.T) {
	env := setupAdminEnv(t)
	ctx := context.Background()
	other, dev, ch, stranger, msg := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	ts := time.Now().UTC().Truncate(time.Millisecond)
	suffix := strings.ReplaceAll(uuid.NewString(), "-", "")[:10]
	t.Cleanup(func() {
		c := context.Background()
		_, _ = env.pool.Exec(c, `DELETE FROM message_reports WHERE message_id = $1`, msg)
		_, _ = env.st.PurgeChannel(c, ch)
		_, _ = env.pool.Exec(c, `DELETE FROM users WHERE id = ANY($1)`, []uuid.UUID{other, stranger})
	})
	for _, st := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (id, handle, username, display_name, email) VALUES
		    ($1,$3,$3,'Other',$5),($2,$4,$4,'Stranger',$6)`,
			[]any{other, stranger, "rpo_" + suffix, "rps_" + suffix, "rpo_" + suffix + "@x.invalid", "rps_" + suffix + "@x.invalid"}},
		{`INSERT INTO channels (id, name, created_by) VALUES ($1,'reported',$2)`, []any{ch, env.userID}},
		{`INSERT INTO channel_seq (channel_id) VALUES ($1)`, []any{ch}},
		{`INSERT INTO channel_members (channel_id, user_id, role) VALUES ($1,$2,'owner'),($1,$3,'member')`,
			[]any{ch, env.userID, other}},
		{`INSERT INTO devices (id, user_id) VALUES ($1,$2)`, []any{dev, other}},
		{`INSERT INTO messages (id, channel_id, sender_device_id, seq, ts, body) VALUES ($1,$2,$3,1,$4,'\x01')`,
			[]any{msg, ch, dev, ts}},
	} {
		if _, err := env.pool.Exec(ctx, st.sql, st.args...); err != nil {
			t.Fatalf("seed %q: %v", st.sql, err)
		}
	}
	body := func(over map[string]any) map[string]any {
		b := map[string]any{
			"channel_id": ch.String(), "message_id": msg.String(), "message_ts": ts.UnixMilli(),
			"reason": "harassment", "note": "rude", "excerpt": "what I saw",
		}
		for k, v := range over {
			b[k] = v
		}
		return b
	}
	code := func(raw []byte) string {
		var e struct {
			Error struct{ Code string } `json:"error"`
		}
		_ = json.Unmarshal(raw, &e)
		return e.Error.Code
	}

	for _, tc := range []struct {
		name   string
		body   map[string]any
		status int
		code   string
	}{
		{"unknown reason", body(map[string]any{"reason": "boring"}), http.StatusBadRequest, "bad_reason"},
		{"bad message id", body(map[string]any{"message_id": "nope"}), http.StatusBadRequest, "bad_message"},
		{"note too long", body(map[string]any{"note": strings.Repeat("x", 1001)}), http.StatusBadRequest, "too_long"},
		{"wrong ts", body(map[string]any{"message_ts": ts.UnixMilli() + 5000}), http.StatusNotFound, "message_not_found"},
		{"unknown field", body(map[string]any{"severity": 9}), http.StatusBadRequest, "bad_json"},
	} {
		status, raw := env.doJSON(http.MethodPost, "/api/reports", env.user, tc.body)
		if status != tc.status || code(raw) != tc.code {
			t.Fatalf("%s: got %d %s, want %d %s", tc.name, status, raw, tc.status, tc.code)
		}
	}

	status, raw := env.doJSON(http.MethodPost, "/api/reports", env.user, body(nil))
	if status != http.StatusCreated {
		t.Fatalf("report = %d %s, want 201", status, raw)
	}
	var created struct{ ID string }
	if err := json.Unmarshal(raw, &created); err != nil || created.ID == "" {
		t.Fatalf("report response %s: %v", raw, err)
	}
	if status, raw := env.doJSON(http.MethodPost, "/api/reports", env.user, body(nil)); status != http.StatusConflict || code(raw) != "already_reported" {
		t.Fatalf("second report = %d %s, want 409 already_reported", status, raw)
	}
	if status, raw := env.doJSON(http.MethodPost, "/api/reports", env.admin, body(nil)); status != http.StatusNotFound || code(raw) != "message_not_found" {
		t.Fatalf("report by a non-member = %d %s, want 404 message_not_found", status, raw)
	}

	if status, _ := env.doJSON(http.MethodGet, "/api/admin/reports", env.user, nil); status != http.StatusForbidden {
		t.Fatalf("reports list as a normal user = %d, want 403", status)
	}
	status, raw = env.doJSON(http.MethodGet, "/api/admin/reports?status=open", env.admin, nil)
	if status != http.StatusOK {
		t.Fatalf("admin list = %d %s", status, raw)
	}
	var list struct {
		Reports []struct {
			ID               string `json:"id"`
			ReportedUserID   string `json:"reported_user_id"`
			ReportedUsername string `json:"reported_username"`
			Excerpt          string `json:"excerpt"`
			ChannelName      string `json:"channel_name"`
		} `json:"reports"`
		Total int `json:"total"`
	}
	if err := json.Unmarshal(raw, &list); err != nil {
		t.Fatalf("decode list: %v", err)
	}
	var found bool
	for _, r := range list.Reports {
		if r.ID == created.ID {
			found = true
			if r.ReportedUserID != other.String() || r.ReportedUsername != "rpo_"+suffix || r.Excerpt != "what I saw" || r.ChannelName != "reported" {
				t.Fatalf("listed report = %+v", r)
			}
		}
	}
	if !found {
		t.Fatalf("the new report is not in the open list: %s", raw)
	}
	if status, _ := env.doJSON(http.MethodGet, "/api/admin/reports?status=weird", env.admin, nil); status != http.StatusBadRequest {
		t.Fatalf("bad status = %d, want 400", status)
	}

	path := "/api/admin/reports/" + created.ID + "/resolve"
	if status, raw := env.doJSON(http.MethodPost, path, env.admin, map[string]any{"resolution": "warned"}); status != http.StatusNoContent {
		t.Fatalf("resolve = %d %s, want 204", status, raw)
	}
	if status, raw := env.doJSON(http.MethodPost, path, env.admin, nil); status != http.StatusConflict || code(raw) != "already_resolved" {
		t.Fatalf("second resolve = %d %s, want 409 already_resolved", status, raw)
	}
	if status, _ := env.doJSON(http.MethodPost, "/api/admin/reports/"+uuid.NewString()+"/resolve", env.admin, nil); status != http.StatusNotFound {
		t.Fatalf("resolve of an unknown report = %d, want 404", status)
	}
	if status, _ := env.doJSON(http.MethodPost, path, env.user, nil); status != http.StatusForbidden {
		t.Fatalf("resolve as a normal user = %d, want 403", status)
	}
}
