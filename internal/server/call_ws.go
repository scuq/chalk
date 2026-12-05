package server

import (
	"context"
	"encoding/json"
	"time"

	"github.com/coder/websocket"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/scuq/chalk/internal/proto"
	"github.com/scuq/chalk/internal/pubsub"
)

// callRingTTL is how long a ring lasts. The client enforces it. The server
// only puts the expiry in the frame.
const callRingTTL = 45 * time.Second

// callPreamble checks the parts of a ring frame that all three frames share.
// It returns the channel, the caller, and the other member of the DM.
// If voice is disabled, the caller is not a member, or the channel is not a
// DM, it sends an error to the client and reports ok as false.
func (h *WSHandler) callPreamble(
	ctx context.Context,
	c *websocket.Conn,
	conn *Conn,
	f proto.Frame,
	channelIDStr string,
) (channelID, callerID, peerID uuid.UUID, ok bool) {
	callerID, _, ok = h.voiceCallerFor(ctx, c, conn, f)
	if !ok {
		return
	}
	channelID, ok = h.requireVoiceMember(ctx, c, f, channelIDStr, callerID)
	if !ok {
		return
	}
	ch, err := h.store.GetChannel(ctx, channelID)
	if err != nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeInternal, "load channel: "+err.Error())
		return channelID, callerID, uuid.Nil, false
	}
	if !ch.IsDM {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeNotDM, "calls ring only in a DM")
		return channelID, callerID, uuid.Nil, false
	}
	members, err := h.store.ListMembersForChannel(ctx, channelID)
	if err != nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeInternal, "members: "+err.Error())
		return channelID, callerID, uuid.Nil, false
	}
	for _, m := range members {
		if m != callerID {
			peerID = m
		}
	}
	if peerID == uuid.Nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeNotDM, "this DM has no other member")
		return channelID, callerID, uuid.Nil, false
	}
	return channelID, callerID, peerID, true
}

// handleCallRing rings the other member of a DM. The two members must still
// be accepted friends, because a DM can outlive a friendship. The server
// pushes call_incoming to every connection of the other member and then
// sends call_ring_ack. It stores no ring.
func (h *WSHandler) handleCallRing(ctx context.Context, c *websocket.Conn, conn *Conn, f proto.Frame) {
	var p proto.CallRingPayload
	if err := f.DecodePayload(&p); err != nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeBadPayload, err.Error())
		return
	}
	channelID, callerID, peerID, ok := h.callPreamble(ctx, c, conn, f, p.ChannelID)
	if !ok {
		return
	}
	if h.friends == nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeInternal, "friends store unavailable")
		return
	}
	friends, err := h.friends.AreAcceptedFriends(ctx, callerID, peerID)
	if err != nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeInternal, "friend check: "+err.Error())
		return
	}
	if !friends {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeNotFriends, "you can call only a friend")
		return
	}

	ringID := uuid.NewString()
	expiresAt := time.Now().Add(callRingTTL).UnixMilli()
	incoming, _ := proto.NewFrame(proto.TypeCallIncoming, "", proto.CallIncomingPayload{
		ChannelID:  channelID.String(),
		RingID:     ringID,
		FromUserID: callerID.String(),
		ExpiresAt:  expiresAt,
	})
	if err := h.publishCallFrame(ctx, peerID, channelID, "", incoming); err != nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeInternal, "ring: "+err.Error())
		return
	}
	ack, _ := proto.NewFrame(proto.TypeCallRingAck, f.Ref, proto.CallRingAckPayload{
		ChannelID: channelID.String(),
		RingID:    ringID,
		ExpiresAt: expiresAt,
	})
	if err := writeFrame(ctx, c, ack, h.cfg.WriteTimeout); err != nil {
		h.logger.Printf("call_ring_ack write: %v", err)
	}
}

// handleCallRingCancel ends a ring for the caller. It relays call_ring_end
// with the reason cancelled.
func (h *WSHandler) handleCallRingCancel(ctx context.Context, c *websocket.Conn, conn *Conn, f proto.Frame) {
	h.endRing(ctx, c, conn, f, proto.CallEndCancelled, proto.TypeCallRingCancelAck)
}

// handleCallDecline ends a ring for the callee. It relays call_ring_end
// with the reason declined.
func (h *WSHandler) handleCallDecline(ctx context.Context, c *websocket.Conn, conn *Conn, f proto.Frame) {
	h.endRing(ctx, c, conn, f, proto.CallEndDeclined, proto.TypeCallDeclineAck)
}

// endRing relays call_ring_end with reason to the other member of the DM. It
// also relays it to the other connections of the sender, so a second device
// stops ringing. It then sends the ack of type ackType. The server keeps no
// ring table, so it relays the ring id and does not check it.
func (h *WSHandler) endRing(
	ctx context.Context,
	c *websocket.Conn,
	conn *Conn,
	f proto.Frame,
	reason, ackType string,
) {
	var p proto.CallRingRefPayload
	if err := f.DecodePayload(&p); err != nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeBadPayload, err.Error())
		return
	}
	channelID, callerID, peerID, ok := h.callPreamble(ctx, c, conn, f, p.ChannelID)
	if !ok {
		return
	}
	end, _ := proto.NewFrame(proto.TypeCallRingEnd, "", proto.CallRingEndPayload{
		ChannelID: channelID.String(),
		RingID:    p.RingID,
		Reason:    reason,
	})
	if err := h.publishCallFrame(ctx, peerID, channelID, "", end); err != nil {
		h.sendError(ctx, c, f.Ref, proto.ErrCodeInternal, "ring end: "+err.Error())
		return
	}
	if err := h.publishCallFrame(ctx, callerID, channelID, conn.ID, end); err != nil {
		h.logger.Printf("call: ring end to own devices: %v", err)
	}
	ack, _ := proto.NewFrame(ackType, f.Ref, proto.CallRingRefPayload{
		ChannelID: channelID.String(),
		RingID:    p.RingID,
	})
	if err := writeFrame(ctx, c, ack, h.cfg.WriteTimeout); err != nil {
		h.logger.Printf("%s write: %v", ackType, err)
	}
}

// announceCallAnswered sends call_ring_end with the reason answered to both
// members of a DM, except the connection that joined. The voice join calls it
// when the join brings the room to two participants. The caller already waits
// in the call while it rings, so the first join must not end the ring. It does
// nothing for a channel that is not a DM.
func (h *WSHandler) announceCallAnswered(ctx context.Context, conn *Conn, channelID, joinerID uuid.UUID) {
	ch, err := h.store.GetChannel(ctx, channelID)
	if err != nil || !ch.IsDM {
		return
	}
	members, err := h.store.ListMembersForChannel(ctx, channelID)
	if err != nil {
		h.logger.Printf("call: answered members: %v", err)
		return
	}
	end, _ := proto.NewFrame(proto.TypeCallRingEnd, "", proto.CallRingEndPayload{
		ChannelID: channelID.String(),
		Reason:    proto.CallEndAnswered,
	})
	for _, m := range members {
		except := ""
		if m == joinerID {
			except = conn.ID
		}
		if err := h.publishCallFrame(ctx, m, channelID, except, end); err != nil {
			h.logger.Printf("call: answered push to %s: %v", m, err)
		}
	}
}

// publishCallFrame publishes frame on the global topic as an event of kind
// "call". Every chalkd instance then delivers it to the connections of
// recipient, except the connection with the ID exceptConnID.
func (h *WSHandler) publishCallFrame(
	ctx context.Context,
	recipient, channelID uuid.UUID,
	exceptConnID string,
	frame proto.Frame,
) error {
	wire, err := json.Marshal(frame)
	if err != nil {
		return err
	}
	return pgxBegin(ctx, h.store, func(tx pgx.Tx) error {
		return pubsub.PublishWithTx(ctx, tx, pubsub.Event{
			Kind:                "call",
			UserID:              recipient,
			ChannelID:           channelID,
			SenderConnID:        exceptConnID,
			InstanceID:          h.instanceID,
			ChannelEventPayload: wire,
		})
	})
}

// handleCallEvent sends the frame of a "call" event to the connections of
// the recipient, except the one the event names.
func (s *Server) handleCallEvent(ev pubsub.Event) {
	if ev.UserID == uuid.Nil || len(ev.ChannelEventPayload) == 0 {
		return
	}
	s.hub.FanOutToUser(ev.UserID.String(), ev.SenderConnID, ev.ChannelEventPayload)
}
