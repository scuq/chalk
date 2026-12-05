package store

// 149-1: a DM can hold a call (skips without CHALK_TEST_PGURL).
//
// A DM stays a text channel, so the voice join gate must accept it through
// is_dm and not through channel_type. The test checks four limits of that
// change. A third user is refused, because the join clamps a DM to two. A
// plain text channel is still refused. A DM still cannot be created as a
// voice channel. An emptied DM call does not purge the chat of the DM.
// The store does not check membership, so the third user is not a member.

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
)

func TestJoinVoiceInDM(t *testing.T) {
	pool := openProbeDB(t, "chalk_probe_voice_dm")
	s := &Store{Pool: pool}
	ctx := context.Background()

	alice, bob, carol := uuid.New(), uuid.New(), uuid.New()
	if _, err := pool.Exec(ctx,
		`INSERT INTO users (id, handle, username, display_name, email) VALUES
		   ($1,'vdm_a','vdm_a','A','vdm_a@x.test'),
		   ($2,'vdm_b','vdm_b','B','vdm_b@x.test'),
		   ($3,'vdm_c','vdm_c','C','vdm_c@x.test')`, alice, bob, carol); err != nil {
		t.Fatal(err)
	}

	dm, err := s.CreateChannel(ctx, CreateChannelInput{
		Name: "dm", CreatedBy: alice, IsDM: true, MemberIDs: []uuid.UUID{bob},
	})
	if err != nil {
		t.Fatalf("create DM: %v", err)
	}
	if dm.ChannelType == "voice" {
		t.Fatalf("a DM must stay a text channel, got %q", dm.ChannelType)
	}

	if _, err := s.JoinVoice(ctx, dm.ID, alice, uuid.New(), "conn-a", 8); err != nil {
		t.Fatalf("alice joins the DM call: %v", err)
	}
	roster, err := s.JoinVoice(ctx, dm.ID, bob, uuid.New(), "conn-b", 8)
	if err != nil {
		t.Fatalf("bob joins the DM call: %v", err)
	}
	if len(roster) != 2 {
		t.Errorf("roster has %d entries, want 2", len(roster))
	}

	if _, err := s.JoinVoice(ctx, dm.ID, carol, uuid.New(), "conn-c", 8); !errors.Is(err, ErrVoiceRoomFull) {
		t.Errorf("third joiner in a DM: want ErrVoiceRoomFull, got %v", err)
	}

	text, err := s.CreateChannel(ctx, CreateChannelInput{
		Name: "plain", CreatedBy: alice, MemberIDs: []uuid.UUID{bob},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.JoinVoice(ctx, text.ID, alice, uuid.New(), "conn-t", 8); !errors.Is(err, ErrNotVoiceChannel) {
		t.Errorf("call in a plain text channel: want ErrNotVoiceChannel, got %v", err)
	}

	if _, err := s.CreateChannel(ctx, CreateChannelInput{
		Name: "voice-dm", CreatedBy: alice, IsDM: true, ChannelType: "voice",
		MemberIDs: []uuid.UUID{carol},
	}); !errors.Is(err, ErrBadChannelType) {
		t.Errorf("create a voice DM: want ErrBadChannelType, got %v", err)
	}

	for _, u := range []uuid.UUID{alice, bob} {
		if _, err := pool.Exec(ctx,
			`DELETE FROM voice_participants WHERE channel_id = $1 AND user_id = $2`, dm.ID, u); err != nil {
			t.Fatal(err)
		}
	}
	purged, _, err := s.PurgeVoiceScratchIfEmpty(ctx, dm.ID)
	if err != nil {
		t.Fatal(err)
	}
	if purged {
		t.Error("an empty DM call purged the DM like a voice room's scratch chat")
	}
}
