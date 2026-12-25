package store

// 161-1: PurgeUser (the shared account deletion) against a real Postgres
// (skips without CHALK_TEST_PGURL).
//
// Seeds Alice, who is in four channels: a DM with Bob, a channel that she
// owns with Bob and Carol (Carol is an admin), a channel that she owns with
// one guest only, and a channel that Bob owns. She has a message, an
// attachment, key wraps, and a proposal with a vote. The test deletes her and
// asserts these results: the DM and the guest-only channel are purged, the
// owned channel passes to Carol in both channel_members.role and
// channels.created_by, her key wraps are gone, rotation is pending in the two
// channels that stay, her message and attachment stay, the governance rows
// stay unchanged, and the admin cannot be deleted. Slice 161-2 adds a voice
// row for Alice and one for Bob. The test asserts that VoiceLeft holds only
// the row of Alice, and that the row of Bob stays. Before this slice, the
// delete of a user with a DM rolled back.

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// delIDs holds the ids that seedAccountDelete creates.
type delIDs struct {
	alice, bob, carol, guest, admin uuid.UUID
	devA, devB                      uuid.UUID
	dm, handed, guestOnly, bobs     uuid.UUID
	msgA, attA, prop                uuid.UUID
}

// seedAccountDelete inserts the rows that the header comment describes and
// returns their ids.
func seedAccountDelete(t *testing.T, pool *pgxpool.Pool) delIDs {
	t.Helper()
	ctx := context.Background()
	id := delIDs{
		alice: uuid.New(), bob: uuid.New(), carol: uuid.New(), guest: uuid.New(), admin: uuid.New(),
		devA: uuid.New(), devB: uuid.New(),
		dm: uuid.New(), handed: uuid.New(), guestOnly: uuid.New(), bobs: uuid.New(),
		msgA: uuid.New(), attA: uuid.New(), prop: uuid.New(),
	}
	for _, st := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (id, handle, username, display_name, email) VALUES
		    ($1,'alice','alice','Alice','alice@x.test'),
		    ($2,'bob','bob','Bob','bob@x.test'),
		    ($3,'carol','carol','Carol','carol@x.test'),
		    ($4,'guest_d','guest_d','Gast','guest_d@guest.invalid')`,
			[]any{id.alice, id.bob, id.carol, id.guest}},
		{`INSERT INTO users (id, handle, username, display_name, email, role) VALUES
		    ($1,'root','root','Root','root@x.test','admin')`, []any{id.admin}},
		{`INSERT INTO channels (id, name, is_dm, created_by) VALUES
		    ($1,'dm',TRUE,$5),($2,'handed',FALSE,$5),($3,'guestonly',FALSE,$5),($4,'bobs',FALSE,$6)`,
			[]any{id.dm, id.handed, id.guestOnly, id.bobs, id.alice, id.bob}},
		{`INSERT INTO channel_seq (channel_id) VALUES ($1),($2),($3),($4)`,
			[]any{id.dm, id.handed, id.guestOnly, id.bobs}},
		{`UPDATE users SET guest_channel_id = $2 WHERE id = $1`, []any{id.guest, id.guestOnly}},
		{`INSERT INTO channel_members (channel_id, user_id, role, joined_at) VALUES
		    ($1,$5,'member',now()),($1,$6,'member',now()),
		    ($2,$5,'owner',now() - interval '3 day'),
		    ($2,$6,'member',now() - interval '2 day'),
		    ($2,$7,'admin',now() - interval '1 day'),
		    ($3,$5,'owner',now()),($3,$8,'member',now()),
		    ($4,$6,'owner',now()),($4,$5,'member',now())`,
			[]any{id.dm, id.handed, id.guestOnly, id.bobs, id.alice, id.bob, id.carol, id.guest}},
		{`INSERT INTO devices (id, user_id) VALUES ($1,$2),($3,$4)`,
			[]any{id.devA, id.alice, id.devB, id.bob}},
		{`INSERT INTO channel_keys (channel_id, key_version, recipient_id, wrap_suite, wrap_blob) VALUES
		    ($1,1,$2,1,'\x01'),($1,1,$3,1,'\x02'),($4,1,$2,1,'\x03'),($4,1,$5,1,'\x04')`,
			[]any{id.handed, id.alice, id.carol, id.bobs, id.bob}},
		{`INSERT INTO messages (id, channel_id, sender_device_id, seq, ts, body) VALUES
		    ($1,$2,$3,1,now(),'\x01'),($4,$5,$6,1,now(),'\x02')`,
			[]any{id.msgA, id.bobs, id.devA, uuid.New(), id.dm, id.devB}},
		{`INSERT INTO attachments (id, channel_id, uploader_device_id, key_version, byte_len, enc_meta, status)
		    VALUES ($1,$2,$3,1,1,'\x01','complete')`, []any{id.attA, id.bobs, id.devA}},
		{`INSERT INTO proposals (id, channel_id, type, target_id, created_by, expires_at,
		     window_days, min_eligible, quorum_percent, pass_percent, supermajority_percent)
		    VALUES ($1,$2,'remove_member',$3,$4, now() + interval '1 day', 7, 2, 50, 50, 66)`,
			[]any{id.prop, id.bobs, id.bob, id.alice}},
		{`INSERT INTO proposal_eligibility (proposal_id, voter_id) VALUES ($1,$2),($1,$3)`,
			[]any{id.prop, id.alice, id.bob}},
		{`INSERT INTO proposal_votes (proposal_id, voter_id, vote) VALUES ($1,$2,'yes')`,
			[]any{id.prop, id.alice}},
		{`INSERT INTO voice_participants (channel_id, user_id, device_id, conn_id) VALUES
		    ($1,$2,$3,'conn-a'),($1,$4,$5,'conn-b')`,
			[]any{id.bobs, id.alice, id.devA, id.bob, id.devB}},
	} {
		if _, err := pool.Exec(ctx, st.sql, st.args...); err != nil {
			t.Fatalf("seed %q: %v", st.sql, err)
		}
	}
	return id
}

// count runs a query that returns one integer and returns that integer.
func count(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatalf("%q: %v", sql, err)
	}
	return n
}

func TestPurgeUserAccountDeletion(t *testing.T) {
	pool := openProbeDB(t, "chalk_account_delete_probe")
	id := seedAccountDelete(t, pool)
	ctx := context.Background()
	s := &Store{Pool: pool}

	if _, err := s.PurgeUser(ctx, id.admin); !errors.Is(err, ErrCannotModifyAdmin) {
		t.Fatalf("PurgeUser(admin) err = %v, want ErrCannotModifyAdmin", err)
	}

	ad, err := s.PurgeUser(ctx, id.alice)
	if err != nil {
		t.Fatalf("PurgeUser: %v", err)
	}
	if ad.UserID != id.alice || ad.Email != "alice@x.test" || ad.Username != "alice" {
		t.Fatalf("identity = %+v", ad.PurgedUser)
	}

	purged := map[uuid.UUID]PurgeChannelStats{}
	for _, p := range ad.Purged {
		purged[p.ChannelID] = p.Stats
	}
	if len(purged) != 2 {
		t.Fatalf("Purged = %+v, want the DM and the guest-only channel", ad.Purged)
	}
	if st, ok := purged[id.dm]; !ok || st.Messages != 1 || len(st.MemberIDs) != 2 {
		t.Fatalf("DM purge = %+v (present %v)", st, ok)
	}
	if st, ok := purged[id.guestOnly]; !ok || len(st.GuestIDs) != 1 || st.GuestIDs[0] != id.guest {
		t.Fatalf("guest-only purge = %+v (present %v)", st, ok)
	}
	if n := count(t, pool, `SELECT count(*) FROM channels WHERE id = ANY($1)`,
		[]uuid.UUID{id.dm, id.guestOnly}); n != 0 {
		t.Fatalf("%d purged channels survive", n)
	}
	if n := count(t, pool, `SELECT count(*) FROM users WHERE id = $1`, id.guest); n != 0 {
		t.Fatal("guest of the purged channel survives")
	}

	if len(ad.HandedOver) != 1 || ad.HandedOver[0] != (OwnerHandover{ChannelID: id.handed, NewOwner: id.carol}) {
		t.Fatalf("HandedOver = %+v, want handed -> carol (the admin)", ad.HandedOver)
	}
	if n := count(t, pool, `SELECT count(*) FROM channel_members
		WHERE channel_id = $1 AND user_id = $2 AND role = 'owner'`, id.handed, id.carol); n != 1 {
		t.Fatal("carol is not the owner of the handed-over channel")
	}
	if n := count(t, pool, `SELECT count(*) FROM channels WHERE id = $1 AND created_by = $2`,
		id.handed, id.carol); n != 1 {
		t.Fatal("channels.created_by was not handed over")
	}

	left := map[uuid.UUID]bool{}
	for _, c := range ad.Left {
		left[c] = true
	}
	if len(left) != 2 || !left[id.handed] || !left[id.bobs] {
		t.Fatalf("Left = %v, want handed and bobs", ad.Left)
	}
	if n := count(t, pool, `SELECT count(*) FROM channels
		WHERE id = ANY($1) AND rotation_pending AND rotation_due_from = current_key_version`,
		[]uuid.UUID{id.handed, id.bobs}); n != 2 {
		t.Fatalf("rotation marked on %d of 2 channels", n)
	}
	if n := count(t, pool, `SELECT count(*) FROM channel_keys WHERE recipient_id = $1`, id.alice); n != 0 {
		t.Fatal("alice's key wraps survive")
	}
	if n := count(t, pool, `SELECT count(*) FROM channel_keys WHERE recipient_id <> $1`, id.alice); n != 2 {
		t.Fatalf("other members' key wraps: %d, want 2", n)
	}
	if n := count(t, pool, `SELECT count(*) FROM channel_members WHERE channel_id = $1 AND user_id = $2 AND role = 'owner'`,
		id.bobs, id.bob); n != 1 {
		t.Fatal("bob lost the owner role of his own channel")
	}

	if n := count(t, pool, `SELECT count(*) FROM messages WHERE id = $1 AND sender_device_id IS NULL`, id.msgA); n != 1 {
		t.Fatal("alice's message in a kept channel is gone or still names her device")
	}
	if n := count(t, pool, `SELECT count(*) FROM attachments WHERE id = $1`, id.attA); n != 1 {
		t.Fatal("alice's attachment in a kept channel is gone")
	}
	if n := count(t, pool, `SELECT count(*) FROM proposals WHERE id = $1 AND created_by = $2`, id.prop, id.alice); n != 1 {
		t.Fatal("proposal created by alice is gone")
	}
	if n := count(t, pool, `SELECT count(*) FROM proposal_votes WHERE proposal_id = $1`, id.prop); n != 1 {
		t.Fatal("alice's vote is gone")
	}
	if n := count(t, pool, `SELECT count(*) FROM proposal_eligibility WHERE proposal_id = $1`, id.prop); n != 2 {
		t.Fatal("the frozen eligibility snapshot changed")
	}

	if len(ad.VoiceLeft) != 1 || ad.VoiceLeft[0].ChannelID != id.bobs || ad.VoiceLeft[0].DeviceID != id.devA {
		t.Fatalf("VoiceLeft = %+v, want alice's one row in bobs", ad.VoiceLeft)
	}
	if n := count(t, pool, `SELECT count(*) FROM voice_participants WHERE user_id = $1`, id.bob); n != 1 {
		t.Fatal("bob's voice row is gone")
	}

	if n := count(t, pool, `SELECT count(*) FROM users WHERE id = ANY($1)`,
		[]uuid.UUID{id.bob, id.carol, id.admin}); n != 3 {
		t.Fatalf("bystander users left: %d, want 3", n)
	}
	if _, err := s.PurgeUser(ctx, id.alice); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second PurgeUser err = %v, want ErrNotFound", err)
	}
}
