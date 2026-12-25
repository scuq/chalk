package store

// 162-1: reports of a message against a real Postgres (skips without
// CHALK_TEST_PGURL).
//
// Seeds Alice and Bob in one channel, a second channel with Alice only, Carol
// outside both, and one message that Bob sent. The test asserts these results:
// Alice can report the message, and a second open report is refused. The
// refusals are the own message, a non-member, a message in another channel, a
// wrong timestamp, and an unknown reason. The list holds the names, the
// channel name, and the excerpt. A resolution works once, and a second
// resolution and an unknown id fail. The open, resolved, and all lists
// differ, and an unknown status fails. After a resolution the same reporter
// can report again. After the deletion of both users the two reports stay,
// and they name nobody.

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestMessageReports(t *testing.T) {
	pool := openProbeDB(t, "chalk_reports_probe")
	ctx := context.Background()
	s := &Store{Pool: pool}
	alice, bob, carol, admin := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	devB, ch, other, msg := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	ts := time.Now().UTC().Truncate(time.Millisecond)
	for _, st := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (id, handle, username, display_name, email) VALUES
		    ($1,'rep_alice','rep_alice','A','ra@x.test'),($2,'rep_bob','rep_bob','B','rb@x.test'),
		    ($3,'rep_carol','rep_carol','C','rc@x.test'),($4,'rep_admin','rep_admin','D','rd@x.test')`, []any{alice, bob, carol, admin}},
		{`INSERT INTO channels (id, name, created_by) VALUES ($1,'room',$3),($2,'other',$3)`, []any{ch, other, alice}},
		{`INSERT INTO channel_seq (channel_id) VALUES ($1),($2)`, []any{ch, other}},
		{`INSERT INTO channel_members (channel_id, user_id, role) VALUES ($1,$2,'owner'),($1,$3,'member'),($4,$2,'owner')`,
			[]any{ch, alice, bob, other}},
		{`INSERT INTO devices (id, user_id) VALUES ($1,$2)`, []any{devB, bob}},
		{`INSERT INTO messages (id, channel_id, sender_device_id, seq, ts, body) VALUES ($1,$2,$3,1,$4,'\x01')`,
			[]any{msg, ch, devB, ts}},
	} {
		if _, err := pool.Exec(ctx, st.sql, st.args...); err != nil {
			t.Fatalf("seed %q: %v", st.sql, err)
		}
	}
	in := func(reporter, channel uuid.UUID, at time.Time) CreateReportInput {
		return CreateReportInput{ReporterID: reporter, ChannelID: channel, MessageID: msg, MessageTS: at,
			Reason: "harassment", Note: "rude", Excerpt: "the text alice saw"}
	}

	id, err := s.CreateReport(ctx, in(alice, ch, ts))
	if err != nil {
		t.Fatalf("CreateReport: %v", err)
	}
	for _, tc := range []struct {
		name string
		in   CreateReportInput
		want error
	}{
		{"second open report", in(alice, ch, ts), ErrAlreadyReported},
		{"own message", in(bob, ch, ts), ErrReportOwn},
		{"not a member", in(carol, ch, ts), ErrNotAMember},
		{"wrong channel", in(alice, other, ts), ErrMessageNotFound},
		{"wrong ts", in(alice, ch, ts.Add(time.Second)), ErrMessageNotFound},
	} {
		if _, err := s.CreateReport(ctx, tc.in); !errors.Is(err, tc.want) {
			t.Fatalf("%s: err = %v, want %v", tc.name, err, tc.want)
		}
	}
	bad := in(alice, ch, ts)
	bad.Reason = "boring"
	if _, err := s.CreateReport(ctx, bad); err == nil {
		t.Fatal("an unknown reason was accepted")
	}

	open, err := s.ListReports(ctx, ListReportsParams{})
	if err != nil {
		t.Fatalf("ListReports: %v", err)
	}
	if open.Total != 1 || len(open.Reports) != 1 {
		t.Fatalf("open = %+v, want one", open)
	}
	r := open.Reports[0]
	if r.ID != id || r.ReporterName != "rep_alice" || r.ReportedUserName != "rep_bob" || r.ChannelName != "room" ||
		r.ReportedUserID == nil || *r.ReportedUserID != bob || r.Excerpt != "the text alice saw" || r.ResolvedAt != nil {
		t.Fatalf("report = %+v", r)
	}

	if err := s.ResolveReport(ctx, id, admin, "warned the user"); err != nil {
		t.Fatalf("ResolveReport: %v", err)
	}
	if err := s.ResolveReport(ctx, id, admin, "again"); !errors.Is(err, ErrReportResolved) {
		t.Fatalf("second resolve err = %v, want ErrReportResolved", err)
	}
	if err := s.ResolveReport(ctx, uuid.New(), admin, ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown resolve err = %v, want ErrNotFound", err)
	}
	if res, _ := s.ListReports(ctx, ListReportsParams{Status: "open"}); res.Total != 0 {
		t.Fatalf("open after resolve = %d, want 0", res.Total)
	}
	resolved, _ := s.ListReports(ctx, ListReportsParams{Status: "resolved"})
	if resolved.Total != 1 || resolved.Reports[0].Resolution != "warned the user" ||
		resolved.Reports[0].ResolvedBy == nil || *resolved.Reports[0].ResolvedBy != admin {
		t.Fatalf("resolved = %+v", resolved)
	}
	if _, err := s.ListReports(ctx, ListReportsParams{Status: "weird"}); err == nil {
		t.Fatal("an unknown status was accepted")
	}

	if _, err := s.CreateReport(ctx, in(alice, ch, ts)); err != nil {
		t.Fatalf("report again after resolve: %v", err)
	}

	if _, err := s.PurgeUser(ctx, bob); err != nil {
		t.Fatalf("PurgeUser(reported user): %v", err)
	}
	if _, err := s.PurgeUser(ctx, alice); err != nil {
		t.Fatalf("PurgeUser(reporter): %v", err)
	}
	all, _ := s.ListReports(ctx, ListReportsParams{Status: "all"})
	if all.Total != 2 {
		t.Fatalf("reports after both users are deleted = %d, want 2", all.Total)
	}
	for _, r := range all.Reports {
		if r.ReporterID != nil || r.ReportedUserID != nil {
			t.Fatalf("a deleted user is still named: %+v", r)
		}
	}
}
