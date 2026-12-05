// 149-2: tests of the ring frames and the answered end of a ring.

package integration

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/google/uuid"

	"github.com/scuq/chalk/internal/friends"
	"github.com/scuq/chalk/internal/proto"
	"github.com/scuq/chalk/internal/server"
	"github.com/scuq/chalk/internal/store"
)

// callWSConfig returns a WebSocket configuration with voice turned on.
func callWSConfig() server.WSConfig {
	cfg := server.DefaultWSConfig()
	cfg.Voice = server.VoiceWSConfig{Enabled: true, MaxParticipants: 5}
	return cfg
}

// startCallServer starts a test server with voice and the friends store.
func startCallServer(t *testing.T, cfg server.WSConfig) (string, func()) {
	t.Helper()
	return startTestServerWith(t, cfg, func(o *server.Options) {
		o.Friends = &friends.Store{Pool: o.Store.Pool}
	})
}

// newDM creates a DM between a and b and removes it when the test ends.
func newDM(t *testing.T, st *store.Store, a, b uuid.UUID) uuid.UUID {
	t.Helper()
	ch, err := st.CreateChannel(ctx(t), store.CreateChannelInput{
		Name: "dm", CreatedBy: a, IsDM: true, MemberIDs: []uuid.UUID{b},
	})
	if err != nil {
		t.Fatalf("create DM: %v", err)
	}
	t.Cleanup(func() { _, _ = st.PurgeChannel(context.Background(), ch.ID) })
	return ch.ID
}

// befriend makes a and b accepted friends and removes the friendship when the
// test ends.
func befriend(t *testing.T, st *store.Store, a, b uuid.UUID) {
	t.Helper()
	seedFriendship08(t, st, a.String(), b.String())
	t.Cleanup(func() {
		_, _ = st.Pool.Exec(context.Background(),
			`DELETE FROM friendships WHERE (user_a = $1 AND user_b = $2) OR (user_a = $2 AND user_b = $1)`, a, b)
	})
}

// sendFrame writes one frame to c and returns its ref.
func sendFrame(t *testing.T, c *websocket.Conn, typ string, payload any) string {
	t.Helper()
	ref := uuid.NewString()
	f, err := proto.NewFrame(typ, ref, payload)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(f)
	if err := c.Write(ctx(t), websocket.MessageText, b); err != nil {
		t.Fatalf("write %s: %v", typ, err)
	}
	return ref
}

// expectAck reads until the frame with ref arrives and checks its type.
func expectAck(t *testing.T, c *websocket.Conn, ref, typ string, into any) {
	t.Helper()
	f := readUntil(t, c, func(f proto.Frame) bool { return f.Ref == ref })
	if f.Type != typ {
		var e proto.ErrorPayload
		_ = f.DecodePayload(&e)
		t.Fatalf("want %s, got %s %+v", typ, f.Type, e)
	}
	if into != nil {
		if err := f.DecodePayload(into); err != nil {
			t.Fatal(err)
		}
	}
}

// expectPush reads until a frame of type typ arrives and decodes it into into.
func expectPush(t *testing.T, c *websocket.Conn, typ string, into any) {
	t.Helper()
	f := readUntil(t, c, func(f proto.Frame) bool { return f.Type == typ })
	if err := f.DecodePayload(into); err != nil {
		t.Fatal(err)
	}
}

// expectRingEnd reads the next call_ring_end and checks its channel and reason.
func expectRingEnd(t *testing.T, c *websocket.Conn, channelID uuid.UUID, reason string) {
	t.Helper()
	var p proto.CallRingEndPayload
	expectPush(t, c, proto.TypeCallRingEnd, &p)
	if p.ChannelID != channelID.String() || p.Reason != reason {
		t.Fatalf("ring end = %+v, want channel %s reason %s", p, channelID, reason)
	}
}

// ring sends call_ring from caller and returns the ack. It checks that the
// ring expires in about 45 s.
func ring(t *testing.T, caller *websocket.Conn, dm uuid.UUID) proto.CallRingAckPayload {
	t.Helper()
	var ack proto.CallRingAckPayload
	expectAck(t, caller, sendFrame(t, caller, proto.TypeCallRing, proto.CallRingPayload{ChannelID: dm.String()}),
		proto.TypeCallRingAck, &ack)
	if ack.RingID == "" || ack.ChannelID != dm.String() {
		t.Fatalf("ring ack = %+v", ack)
	}
	if left := time.Until(time.UnixMilli(ack.ExpiresAt)); left < 30*time.Second || left > time.Minute {
		t.Errorf("ring expires in %s, want about 45s", left)
	}
	return ack
}

// expectIncoming reads the next call_incoming and checks its fields.
func expectIncoming(t *testing.T, c *websocket.Conn, dm, from uuid.UUID, ringID string) {
	t.Helper()
	var p proto.CallIncomingPayload
	expectPush(t, c, proto.TypeCallIncoming, &p)
	if p.ChannelID != dm.String() || p.FromUserID != from.String() || p.RingID != ringID {
		t.Fatalf("incoming = %+v, want channel %s from %s ring %s", p, dm, from, ringID)
	}
}

// TestCallRingDeclineCancelAnswer rings a friend with two devices. It ends
// the ring by decline, by cancel, and by answer.
func TestCallRingDeclineCancelAnswer(t *testing.T) {
	url, stop := startCallServer(t, callWSConfig())
	defer stop()
	st := openStore(t)
	alice, bob := newUser(t, st), newUser(t, st)
	befriend(t, st, alice, bob)
	dm := newDM(t, st, alice, bob)

	a := dialAs(t, st, url, uuid.NewString(), alice)
	defer a.Close(websocket.StatusNormalClosure, "")
	b1 := dialAs(t, st, url, uuid.NewString(), bob)
	defer b1.Close(websocket.StatusNormalClosure, "")
	b2 := dialAs(t, st, url, uuid.NewString(), bob)
	defer b2.Close(websocket.StatusNormalClosure, "")

	// Ring and decline: both devices of Bob ring. Alice and the other device
	// of Bob get the decline.
	r := ring(t, a, dm)
	expectIncoming(t, b1, dm, alice, r.RingID)
	expectIncoming(t, b2, dm, alice, r.RingID)
	expectAck(t, b1, sendFrame(t, b1, proto.TypeCallDecline,
		proto.CallRingRefPayload{ChannelID: dm.String(), RingID: r.RingID}), proto.TypeCallDeclineAck, nil)
	expectRingEnd(t, a, dm, proto.CallEndDeclined)
	expectRingEnd(t, b2, dm, proto.CallEndDeclined)

	// Ring and cancel.
	r = ring(t, a, dm)
	expectIncoming(t, b1, dm, alice, r.RingID)
	expectIncoming(t, b2, dm, alice, r.RingID)
	expectAck(t, a, sendFrame(t, a, proto.TypeCallRingCancel,
		proto.CallRingRefPayload{ChannelID: dm.String(), RingID: r.RingID}), proto.TypeCallRingCancelAck, nil)
	expectRingEnd(t, b1, dm, proto.CallEndCancelled)
	expectRingEnd(t, b2, dm, proto.CallEndCancelled)

	// Ring and answer: Alice waits in the call and Bob joins. The join of Bob
	// ends the ring.
	r = ring(t, a, dm)
	expectIncoming(t, b1, dm, alice, r.RingID)
	expectIncoming(t, b2, dm, alice, r.RingID)
	expectAck(t, a, sendFrame(t, a, proto.TypeVoiceJoin, proto.VoiceJoinPayload{ChannelID: dm.String()}),
		proto.TypeVoiceJoinAck, nil)
	expectAck(t, b1, sendFrame(t, b1, proto.TypeVoiceJoin, proto.VoiceJoinPayload{ChannelID: dm.String()}),
		proto.TypeVoiceJoinAck, nil)
	expectRingEnd(t, a, dm, proto.CallEndAnswered)
	expectRingEnd(t, b2, dm, proto.CallEndAnswered)
}

// TestCallRingRefusals checks that the server refuses a ring in a group
// channel, from a non-member, and in a DM of two users who are not friends.
func TestCallRingRefusals(t *testing.T) {
	url, stop := startCallServer(t, callWSConfig())
	defer stop()
	st := openStore(t)
	alice, bob, carol, dave := newUser(t, st), newUser(t, st), newUser(t, st), newUser(t, st)
	befriend(t, st, alice, bob)
	dm := newDM(t, st, alice, bob)
	group := newChannel(t, st, alice, bob)
	exFriendDM := newDM(t, st, alice, dave)

	a := dialAs(t, st, url, uuid.NewString(), alice)
	defer a.Close(websocket.StatusNormalClosure, "")
	c := dialAs(t, st, url, uuid.NewString(), carol)
	defer c.Close(websocket.StatusNormalClosure, "")

	expectError(t, a, sendFrame(t, a, proto.TypeCallRing, proto.CallRingPayload{ChannelID: group.String()}),
		proto.ErrCodeNotDM)
	expectError(t, c, sendFrame(t, c, proto.TypeCallRing, proto.CallRingPayload{ChannelID: dm.String()}),
		proto.ErrCodeNotAMember)
	expectError(t, a, sendFrame(t, a, proto.TypeCallRing, proto.CallRingPayload{ChannelID: exFriendDM.String()}),
		proto.ErrCodeNotFriends)
	expectError(t, c, sendFrame(t, c, proto.TypeCallDecline, proto.CallRingRefPayload{ChannelID: dm.String()}),
		proto.ErrCodeNotAMember)
}

// TestCallRingVoiceDisabled checks that a ring fails when voice is off.
func TestCallRingVoiceDisabled(t *testing.T) {
	url, stop := startCallServer(t, server.DefaultWSConfig())
	defer stop()
	st := openStore(t)
	alice, bob := newUser(t, st), newUser(t, st)
	befriend(t, st, alice, bob)
	dm := newDM(t, st, alice, bob)

	a := dialAs(t, st, url, uuid.NewString(), alice)
	defer a.Close(websocket.StatusNormalClosure, "")
	expectError(t, a, sendFrame(t, a, proto.TypeCallRing, proto.CallRingPayload{ChannelID: dm.String()}),
		proto.ErrCodeVoiceDisabled)
}
