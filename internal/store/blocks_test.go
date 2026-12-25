package store

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

// 163-1: DMRecipientBlocked and BlockersOf against a real Postgres.
//
// Alice blocks Bob. The test asserts these results: a DM refuses Bob and not
// Alice, a channel that is not a DM refuses nobody, and BlockersOf names Alice
// for Bob. BlockersOf does not name Bob for Alice, and it returns an empty map
// for an empty list of users.
func TestBlocks(t *testing.T) {
	pool := openProbeDB(t, "chalk_blocks_probe")
	ctx := context.Background()
	s := &Store{Pool: pool}
	alice, bob, carol := uuid.New(), uuid.New(), uuid.New()
	dm, room := uuid.New(), uuid.New()
	for _, st := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (id, handle, username, display_name, email) VALUES
		    ($1,'blk_alice','blk_alice','A','ba@x.test'),($2,'blk_bob','blk_bob','B','bb@x.test'),
		    ($3,'blk_carol','blk_carol','C','bc@x.test')`, []any{alice, bob, carol}},
		{`INSERT INTO channels (id, name, is_dm, created_by) VALUES ($1,'dm',TRUE,$3),($2,'room',FALSE,$3)`, []any{dm, room, alice}},
		{`INSERT INTO channel_seq (channel_id) VALUES ($1),($2)`, []any{dm, room}},
		{`INSERT INTO channel_members (channel_id, user_id, role) VALUES
		    ($1,$3,'member'),($1,$4,'member'),($2,$3,'owner'),($2,$4,'member'),($2,$5,'member')`,
			[]any{dm, room, alice, bob, carol}},
	} {
		if _, err := pool.Exec(ctx, st.sql, st.args...); err != nil {
			t.Fatalf("seed %q: %v", st.sql, err)
		}
	}
	block := func(blocker, blocked uuid.UUID) {
		t.Helper()
		if _, err := pool.Exec(ctx,
			`INSERT INTO friendships (user_a, user_b, status, requested_at) VALUES ($1,$2,'blocked',now())`,
			blocker, blocked); err != nil {
			t.Fatalf("block: %v", err)
		}
	}
	dmBlocked := func(ch, sender uuid.UUID) bool {
		t.Helper()
		b, err := s.DMRecipientBlocked(ctx, ch, sender)
		if err != nil {
			t.Fatalf("DMRecipientBlocked: %v", err)
		}
		return b
	}

	if dmBlocked(dm, bob) || dmBlocked(dm, alice) {
		t.Fatal("a DM without a block refuses a sender")
	}
	block(alice, bob)
	if !dmBlocked(dm, bob) {
		t.Fatal("alice blocked bob, but bob may still send in their DM")
	}
	if dmBlocked(dm, alice) {
		t.Fatal("the blocker is refused in her own DM")
	}
	if dmBlocked(room, bob) {
		t.Fatal("a block refuses sends in a channel that is not a DM")
	}

	got, err := s.BlockersOf(ctx, bob, []uuid.UUID{alice, carol})
	if err != nil {
		t.Fatalf("BlockersOf: %v", err)
	}
	if !got[alice] || got[carol] || len(got) != 1 {
		t.Fatalf("BlockersOf(bob) = %v, want only alice", got)
	}
	if got, _ := s.BlockersOf(ctx, alice, []uuid.UUID{bob, carol}); len(got) != 0 {
		t.Fatalf("a block works backwards: BlockersOf(alice) = %v", got)
	}
	if got, err := s.BlockersOf(ctx, bob, nil); err != nil || len(got) != 0 {
		t.Fatalf("BlockersOf with no users = %v, %v", got, err)
	}
}
