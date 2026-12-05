// 148-3: WebSocket tests for the owner-only ephemeral_end frame. They run
// against a real server and PostgreSQL, and skip without CHALK_TEST_PGURL.
// Each test creates its own users, so the tests need no seeded fixtures.
package integration

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/google/uuid"

	"github.com/scuq/chalk/internal/proto"
	"github.com/scuq/chalk/internal/server"
	"github.com/scuq/chalk/internal/store"
)

// ephemeralWSConfig returns the default WebSocket configuration with
// ephemeral rooms turned on.
func ephemeralWSConfig() server.WSConfig {
	cfg := server.DefaultWSConfig()
	cfg.Ephemeral = server.EphemeralWSConfig{
		Enabled:      true,
		MaxTTL:       24 * time.Hour,
		InviteMaxTTL: time.Hour,
		MaxGuests:    8,
	}
	return cfg
}

// sendEphemeralEnd sends an ephemeral_end frame for channelID on c and returns
// the ref of the frame.
func sendEphemeralEnd(t *testing.T, c *websocket.Conn, channelID uuid.UUID) string {
	t.Helper()
	ref := uuid.NewString()
	f, err := proto.NewFrame(proto.TypeEphemeralEnd, ref,
		proto.EphemeralEndPayload{ChannelID: channelID.String()})
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(f)
	if err := c.Write(ctx(t), websocket.MessageText, b); err != nil {
		t.Fatalf("write ephemeral_end: %v", err)
	}
	return ref
}

// readUntil reads frames from c until match returns true, and returns that
// frame. It skips unrelated frames, for example presence. The test fails after
// 5 seconds without a match.
func readUntil(t *testing.T, c *websocket.Conn, match func(proto.Frame) bool) proto.Frame {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		f := readFrame(t, c, time.Until(deadline))
		if match(f) {
			return f
		}
	}
	t.Fatal("no matching frame before the deadline")
	return proto.Frame{}
}

// expectError makes sure that the frame with the given ref is an error frame
// with the given code.
func expectError(t *testing.T, c *websocket.Conn, ref, code string) {
	t.Helper()
	f := readUntil(t, c, func(f proto.Frame) bool { return f.Ref == ref })
	if f.Type != proto.TypeError {
		t.Fatalf("ref %s: want error %s, got frame %s", ref, code, f.Type)
	}
	var p proto.ErrorPayload
	if err := f.DecodePayload(&p); err != nil {
		t.Fatal(err)
	}
	if p.Code != code {
		t.Fatalf("ref %s: want error code %s, got %s (%s)", ref, code, p.Code, p.Message)
	}
}

// newEphemeralRoom creates a temporary voice room that expires in one hour and
// returns its ID. The owner is owner, and members join as well. The cleanup
// purges the room.
func newEphemeralRoom(t *testing.T, st *store.Store, owner uuid.UUID, members ...uuid.UUID) uuid.UUID {
	t.Helper()
	expires := time.Now().UTC().Add(time.Hour)
	ch, err := st.CreateChannel(ctx(t), store.CreateChannelInput{
		Name: "temp-" + uuid.NewString()[:8], CreatedBy: owner, ChannelType: "voice",
		MemberIDs: members, ExpiresAt: &expires,
	})
	if err != nil {
		t.Fatalf("create ephemeral room: %v", err)
	}
	t.Cleanup(func() { _, _ = st.PurgeChannel(context.Background(), ch.ID) })
	return ch.ID
}

// newGuestIn creates a user, marks it as a guest of channelID, and adds it to
// the channel. It returns the user ID.
func newGuestIn(t *testing.T, st *store.Store, channelID uuid.UUID) uuid.UUID {
	t.Helper()
	id := newUser(t, st)
	if _, err := st.Pool.Exec(ctx(t),
		`UPDATE users SET guest_channel_id = $2 WHERE id = $1`, id, channelID); err != nil {
		t.Fatalf("mark guest: %v", err)
	}
	if _, err := st.Pool.Exec(ctx(t),
		`INSERT INTO channel_members (channel_id, user_id, role) VALUES ($1,$2,'member')`,
		channelID, id); err != nil {
		t.Fatalf("guest membership: %v", err)
	}
	return id
}

// TestEphemeralEndRefusals checks the four refusals of ephemeral_end. A member
// who is not the owner, a user who is not a member, a permanent channel, and an
// unknown channel each get their own error code. The room survives all four.
func TestEphemeralEndRefusals(t *testing.T) {
	url, stop := startTestServerWith(t, ephemeralWSConfig())
	defer stop()
	st := openStore(t)
	owner, member, stranger := newUser(t, st), newUser(t, st), newUser(t, st)
	room := newEphemeralRoom(t, st, owner, member)
	permanent := newChannel(t, st, owner, member)

	m := dialAs(t, st, url, uuid.NewString(), member)
	defer m.Close(websocket.StatusNormalClosure, "")
	expectError(t, m, sendEphemeralEnd(t, m, room), proto.ErrCodeNotChannelCreator)

	s := dialAs(t, st, url, uuid.NewString(), stranger)
	defer s.Close(websocket.StatusNormalClosure, "")
	expectError(t, s, sendEphemeralEnd(t, s, room), proto.ErrCodeNotAMember)

	o := dialAs(t, st, url, uuid.NewString(), owner)
	defer o.Close(websocket.StatusNormalClosure, "")
	expectError(t, o, sendEphemeralEnd(t, o, permanent), proto.ErrCodeNotEphemeral)
	expectError(t, o, sendEphemeralEnd(t, o, uuid.New()), proto.ErrCodeChannelNotFound)

	if _, err := st.GetChannel(ctx(t), room); err != nil {
		t.Fatalf("room must survive every refused end: %v", err)
	}
}

// TestEphemeralEndDisabled checks that ephemeral_end answers
// ephemeral_disabled when the server configuration has ephemeral rooms off.
func TestEphemeralEndDisabled(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()
	st := openStore(t)
	owner := newUser(t, st)
	room := newEphemeralRoom(t, st, owner)

	o := dialAs(t, st, url, uuid.NewString(), owner)
	defer o.Close(websocket.StatusNormalClosure, "")
	expectError(t, o, sendEphemeralEnd(t, o, room), proto.ErrCodeEphemeralDisabled)
}

// TestEphemeralEndByOwner checks the end of a room by its owner. The owner gets
// ephemeral_end_ack. The owner and the other member get a channel_event with
// kind "deleted". The guest connection closes with the reason "room expired".
// Afterwards the channel and the guest user row do not exist.
//
// The guest connects through a normal session, because the hub closes
// connections by user ID.
func TestEphemeralEndByOwner(t *testing.T) {
	url, stop := startTestServerWith(t, ephemeralWSConfig())
	defer stop()
	st := openStore(t)
	owner, member := newUser(t, st), newUser(t, st)
	room := newEphemeralRoom(t, st, owner, member)
	guest := newGuestIn(t, st, room)

	m := dialAs(t, st, url, uuid.NewString(), member)
	defer m.Close(websocket.StatusNormalClosure, "")
	g := dialAs(t, st, url, uuid.NewString(), guest)
	defer g.Close(websocket.StatusNormalClosure, "")
	o := dialAs(t, st, url, uuid.NewString(), owner)
	defer o.Close(websocket.StatusNormalClosure, "")

	ref := sendEphemeralEnd(t, o, room)
	ack := readUntil(t, o, func(f proto.Frame) bool { return f.Ref == ref })
	if ack.Type != proto.TypeEphemeralEndAck {
		var p proto.ErrorPayload
		_ = ack.DecodePayload(&p)
		t.Fatalf("owner end: want %s, got %s %+v", proto.TypeEphemeralEndAck, ack.Type, p)
	}

	isDeleted := func(f proto.Frame) bool {
		if f.Type != proto.TypeChannelEvent {
			return false
		}
		var p proto.ChannelEventPayload
		return f.DecodePayload(&p) == nil && p.Kind == "deleted" && p.Channel.ID == room.String()
	}
	readUntil(t, m, isDeleted)
	readUntil(t, o, isDeleted)

	gctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var closeErr websocket.CloseError
	for {
		_, _, err := g.Read(gctx)
		if err == nil {
			continue
		}
		if !errors.As(err, &closeErr) {
			t.Fatalf("guest connection: want a close frame, got %v", err)
		}
		break
	}
	if closeErr.Reason != "room expired" {
		t.Errorf("guest close reason = %q, want %q", closeErr.Reason, "room expired")
	}

	if _, err := st.GetChannel(ctx(t), room); !errors.Is(err, store.ErrChannelNotFound) {
		t.Errorf("room after end: want ErrChannelNotFound, got %v", err)
	}
	var guests int
	if err := st.Pool.QueryRow(ctx(t), `SELECT count(*) FROM users WHERE id = $1`, guest).Scan(&guests); err != nil {
		t.Fatal(err)
	}
	if guests != 0 {
		t.Errorf("guest user row survived the end")
	}
}
