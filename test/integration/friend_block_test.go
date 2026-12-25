package integration

import (
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/scuq/chalk/internal/friends"
)

// 163-1: the life of a block against a real Postgres.
//
// Alice and Bob become friends and share a DM. Alice blocks Bob. The test
// asserts these results: they are not friends, and a friend request fails in
// both directions with ErrBlocked. Only Alice lists the block. The DM refuses
// Bob and not Alice. A second block changes nothing. After the unblock the
// list is empty and the DM accepts Bob. The friendship does not return, and
// Bob can send a friend request again.
func TestFriendBlockLifecycle(t *testing.T) {
	st := openStore(t)
	c := ctx(t)
	fr := &friends.Store{Pool: st.Pool}
	alice, bob := uuid.New(), uuid.New()
	tag := alice.String()[:8]
	if _, err := st.Pool.Exec(c,
		`INSERT INTO users (id, handle, username, display_name, email) VALUES
		   ($1, $3, $3, 'A', $5), ($2, $4, $4, 'B', $6)`,
		alice, bob, "blka"+tag, "blkb"+tag, "blka"+tag+"@x.test", "blkb"+tag+"@x.test"); err != nil {
		t.Fatalf("seed users: %v", err)
	}
	t.Cleanup(func() {
		_, _ = st.Pool.Exec(ctx(t), `DELETE FROM friendships WHERE user_a = ANY($1) OR user_b = ANY($1)`, []uuid.UUID{alice, bob})
		_, _ = st.Pool.Exec(ctx(t), `DELETE FROM channel_members WHERE user_id = ANY($1)`, []uuid.UUID{alice, bob})
		_, _ = st.Pool.Exec(ctx(t), `DELETE FROM channels WHERE created_by = $1`, alice)
		_, _ = st.Pool.Exec(ctx(t), `DELETE FROM users WHERE id = ANY($1)`, []uuid.UUID{alice, bob})
	})

	if _, err := fr.Request(c, bob, alice); err != nil {
		t.Fatalf("request: %v", err)
	}
	if err := fr.Accept(c, alice, bob); err != nil {
		t.Fatalf("accept: %v", err)
	}
	dm := uuid.New()
	for _, st2 := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO channels (id, name, is_dm, created_by) VALUES ($1, 'dm', TRUE, $2)`, []any{dm, alice}},
		{`INSERT INTO channel_seq (channel_id) VALUES ($1)`, []any{dm}},
		{`INSERT INTO channel_members (channel_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'member')`, []any{dm, alice, bob}},
	} {
		if _, err := st.Pool.Exec(c, st2.sql, st2.args...); err != nil {
			t.Fatalf("seed %q: %v", st2.sql, err)
		}
	}

	if err := fr.Block(c, alice, bob); err != nil {
		t.Fatalf("block: %v", err)
	}
	if ok, _ := fr.AreAcceptedFriends(c, alice, bob); ok {
		t.Fatal("still friends after the block")
	}
	if _, err := fr.Request(c, bob, alice); !errors.Is(err, friends.ErrBlocked) {
		t.Fatalf("request from the blocked user: %v, want ErrBlocked", err)
	}
	if _, err := fr.Request(c, alice, bob); !errors.Is(err, friends.ErrBlocked) {
		t.Fatalf("request from the blocker: %v, want ErrBlocked", err)
	}
	listed := func(us, them uuid.UUID) bool {
		entries, err := fr.List(c, us)
		if err != nil {
			t.Fatalf("list: %v", err)
		}
		for _, e := range entries {
			if e.OtherUserID == them && e.Status == "blocked" {
				return true
			}
		}
		return false
	}
	if !listed(alice, bob) {
		t.Fatal("the blocker does not see her block")
	}
	if listed(bob, alice) {
		t.Fatal("the blocked user sees the block")
	}
	if b, err := st.DMRecipientBlocked(c, dm, bob); err != nil || !b {
		t.Fatalf("bob may still send in the DM: %v %v", b, err)
	}
	if b, _ := st.DMRecipientBlocked(c, dm, alice); b {
		t.Fatal("the blocker may not send in the DM")
	}
	if err := fr.Block(c, alice, bob); err != nil {
		t.Fatalf("block again: %v", err)
	}

	if err := fr.Unblock(c, alice, bob); err != nil {
		t.Fatalf("unblock: %v", err)
	}
	if listed(alice, bob) {
		t.Fatal("the block stays after unblock")
	}
	if b, _ := st.DMRecipientBlocked(c, dm, bob); b {
		t.Fatal("bob is still refused in the DM after unblock")
	}
	if ok, _ := fr.AreAcceptedFriends(c, alice, bob); ok {
		t.Fatal("unblock restored the friendship")
	}
	if _, err := fr.Request(c, bob, alice); err != nil {
		t.Fatalf("request after unblock: %v", err)
	}
}
