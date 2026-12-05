// 149-2: frames that ring the other member of a DM.
// The client sends call_ring, call_ring_cancel, and call_decline.
// The server answers each one with its ack and pushes call_incoming and
// call_ring_end. The server keeps no ring state. The ring times out on the
// client, and the expiry travels in the frame.

package proto

// Client-to-server frame types of a ring.
const (
	TypeCallRing       = "call_ring"
	TypeCallRingCancel = "call_ring_cancel"
	TypeCallDecline    = "call_decline"

	// Server acks of the three frames above.
	TypeCallRingAck       = "call_ring_ack"
	TypeCallRingCancelAck = "call_ring_cancel_ack"
	TypeCallDeclineAck    = "call_decline_ack"

	// Server pushes. call_incoming rings the other member of the DM.
	// call_ring_end stops a ring.
	TypeCallIncoming = "call_incoming"
	TypeCallRingEnd  = "call_ring_end"
)

// ErrCodeNotDM is the error code for a ring in a channel that is not a DM.
const (
	ErrCodeNotDM = "not_dm"
)

// Values of CallRingEndPayload.Reason.
const (
	CallEndAnswered  = "answered"
	CallEndDeclined  = "declined"
	CallEndCancelled = "cancelled"
)

// A CallRingPayload is the payload of call_ring.
type CallRingPayload struct {
	ChannelID string `json:"channel_id"`
}

// A CallRingAckPayload is the payload of call_ring_ack. ExpiresAt is the end
// of the ring in Unix milliseconds.
type CallRingAckPayload struct {
	ChannelID string `json:"channel_id"`
	RingID    string `json:"ring_id"`
	ExpiresAt int64  `json:"expires_at"`
}

// A CallRingRefPayload is the payload of call_ring_cancel, call_decline, and
// their acks. The server relays RingID and does not check it.
type CallRingRefPayload struct {
	ChannelID string `json:"channel_id"`
	RingID    string `json:"ring_id,omitempty"`
}

// A CallIncomingPayload is the payload of call_incoming. FromUserID is the
// caller. ExpiresAt is the end of the ring in Unix milliseconds.
type CallIncomingPayload struct {
	ChannelID  string `json:"channel_id"`
	RingID     string `json:"ring_id"`
	FromUserID string `json:"from_user_id"`
	ExpiresAt  int64  `json:"expires_at"`
}

// A CallRingEndPayload is the payload of call_ring_end. Reason is one of the
// CallEnd constants. RingID is empty when Reason is CallEndAnswered.
type CallRingEndPayload struct {
	ChannelID string `json:"channel_id"`
	RingID    string `json:"ring_id,omitempty"`
	Reason    string `json:"reason"`
}
