package store

// 80-6: CreateChannel with ExpiresAt against a real Postgres (skips without
// CHALK_TEST_PGURL): the ephemeral shape is enforced (voice-only, no DM),
// governance is forced to dictator regardless of the server-wide default,
// and expires_at survives the round trip through every channel read path.
// The file also tests AddMember on an ephemeral channel.

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestCreateEphemeralChannel(t *testing.T) {
	pool := openProbeDB(t, "chalk_ephchan_probe")
	ctx := context.Background()
	s := &Store{Pool: pool}
	// A democratic server-wide default proves the ephemeral override bites.
	s.GovDefaults = GovernanceConfig{Mode: "democratic"}

	creator, other := uuid.New(), uuid.New()
	if _, err := pool.Exec(ctx,
		`INSERT INTO users (id, handle, username, display_name, email) VALUES
		   ($1,'carol','carol','Carol','carol@x.test'),
		   ($2,'dave','dave','Dave','dave@x.test')`, creator, other); err != nil {
		t.Fatal(err)
	}

	expires := time.Now().UTC().Add(2 * time.Hour).Truncate(time.Millisecond)

	// Wrong shapes refuse with the typed error.
	for name, in := range map[string]CreateChannelInput{
		"text": {Name: "t", CreatedBy: creator, ChannelType: "text", ExpiresAt: &expires},
		"dm": {Name: "d", CreatedBy: creator, IsDM: true,
			MemberIDs: []uuid.UUID{other}, ExpiresAt: &expires},
	} {
		if _, err := s.CreateChannel(ctx, in); !errors.Is(err, ErrBadChannelType) {
			t.Errorf("%s: want ErrBadChannelType, got %v", name, err)
		}
	}

	created, err := s.CreateChannel(ctx, CreateChannelInput{
		Name: "quick call", CreatedBy: creator, ChannelType: "voice", ExpiresAt: &expires,
	})
	if err != nil {
		t.Fatalf("create ephemeral: %v", err)
	}
	if created.GovernanceMode != "dictator" {
		t.Errorf("governance = %q, want forced dictator", created.GovernanceMode)
	}
	if created.ExpiresAt == nil || !created.ExpiresAt.Equal(expires) {
		t.Errorf("create returned ExpiresAt = %v, want %v", created.ExpiresAt, expires)
	}

	got, err := s.GetChannel(ctx, created.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.ExpiresAt == nil || !got.ExpiresAt.Equal(expires) {
		t.Errorf("GetChannel ExpiresAt = %v, want %v", got.ExpiresAt, expires)
	}

	listed, err := s.ListChannelsForUser(ctx, creator)
	if err != nil {
		t.Fatal(err)
	}
	if len(listed) != 1 || listed[0].ExpiresAt == nil || !listed[0].ExpiresAt.Equal(expires) {
		t.Errorf("ListChannelsForUser did not carry ExpiresAt: %+v", listed)
	}

	// A permanent channel stays nil everywhere.
	perm, err := s.CreateChannel(ctx, CreateChannelInput{
		Name: "forever", CreatedBy: creator, ChannelType: "voice",
	})
	if err != nil {
		t.Fatal(err)
	}
	if perm.ExpiresAt != nil {
		t.Errorf("permanent channel got ExpiresAt = %v", perm.ExpiresAt)
	}
	if perm.GovernanceMode != "democratic" {
		t.Errorf("permanent channel governance = %q, want the server default", perm.GovernanceMode)
	}
}

// TestAddMemberToEphemeralChannel pins that [Store.AddMember] has no
// expires_at gate. A registered user can join a temporary room after the room
// exists.
//
// The new member gets the role "member". A second add returns
// ErrAlreadyMember. The value of expires_at does not change. The room shows
// in the channel list of the new member with ExpiresAt set.
//
// The test needs a live Postgres through CHALK_TEST_PGURL and skips without it.
func TestAddMemberToEphemeralChannel(t *testing.T) {
	pool := openProbeDB(t, "chalk_ephadd_probe")
	ctx := context.Background()
	s := &Store{Pool: pool}

	creator, late := uuid.New(), uuid.New()
	if _, err := pool.Exec(ctx,
		`INSERT INTO users (id, handle, username, display_name, email) VALUES
		   ($1,'erin','erin','Erin','erin@x.test'),
		   ($2,'frank','frank','Frank','frank@x.test')`, creator, late); err != nil {
		t.Fatal(err)
	}

	expires := time.Now().UTC().Add(2 * time.Hour).Truncate(time.Millisecond)
	room, err := s.CreateChannel(ctx, CreateChannelInput{
		Name: "quick call", CreatedBy: creator, ChannelType: "voice", ExpiresAt: &expires,
	})
	if err != nil {
		t.Fatalf("create ephemeral: %v", err)
	}

	if ok, err := s.IsMember(ctx, room.ID, late); err != nil || ok {
		t.Fatalf("before add: IsMember = %v, %v; want false, nil", ok, err)
	}
	if err := s.AddMember(ctx, room.ID, late); err != nil {
		t.Fatalf("AddMember to ephemeral channel: %v", err)
	}
	if ok, err := s.IsMember(ctx, room.ID, late); err != nil || !ok {
		t.Fatalf("after add: IsMember = %v, %v; want true, nil", ok, err)
	}

	var role string
	if err := pool.QueryRow(ctx,
		`SELECT role FROM channel_members WHERE channel_id = $1 AND user_id = $2`,
		room.ID, late).Scan(&role); err != nil {
		t.Fatal(err)
	}
	if role != "member" {
		t.Errorf("role = %q, want member", role)
	}

	if err := s.AddMember(ctx, room.ID, late); !errors.Is(err, ErrAlreadyMember) {
		t.Errorf("second add: want ErrAlreadyMember, got %v", err)
	}

	got, err := s.GetChannel(ctx, room.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.ExpiresAt == nil || !got.ExpiresAt.Equal(expires) {
		t.Errorf("ExpiresAt after add = %v, want %v unchanged", got.ExpiresAt, expires)
	}

	listed, err := s.ListChannelsForUser(ctx, late)
	if err != nil {
		t.Fatal(err)
	}
	if len(listed) != 1 || listed[0].ID != room.ID || listed[0].ExpiresAt == nil {
		t.Errorf("late member's channel list = %+v, want the temporary room with ExpiresAt", listed)
	}
}
