// Package pubsub bridges between chalkd instances using Postgres
// LISTEN/NOTIFY. Sending a message inserts it into the database and emits
// a NOTIFY in the same transaction; every chalkd instance has a Listener
// goroutine subscribed to the channel and routes incoming notifications
// to local handlers for fan-out to connected WebSocket clients.
//
// Phase 06 extended the Event envelope for presence and friend
// operations. Phase 08 added Kind="channel" (channel_event push) and
// the ChannelEventPayload field to carry the proto.ChannelSummary.
//
// Event Kind discriminator:
//   - "message"   -- message inserted into a channel; carries MessageID, TS,
//     ChannelID. Published per-channel via PublishMessageWithTx;
//     receivers fetch the row.
//   - "presence"  -- aggregated state change; carries UserID. Published on
//     chalk_global.
//   - "friend"    -- friend op; carries UserID (recipient), FromUserID, and
//     FriendKind (request_received/accepted/declined/removed).
//     Published on chalk_global.
//   - "channel"   -- channel membership change (phase 08); carries UserID
//     (recipient), ChannelID, FriendKind (overloaded as
//     channel-event-kind: added/removed), and
//     ChannelEventPayload (JSON-encoded proto.ChannelSummary).
//     Published on chalk_global so non-members receive it.
package pubsub

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Channel is the Postgres NOTIFY channel name for non-channel-scoped
// events (presence, friend, channel-membership pushes). Per-channel
// message events use ChannelTopic(channelID) instead.
const Channel = "chalk_global"

// Event is the shape of every NOTIFY payload. Kept tiny on purpose to
// stay well under PG's 8000-byte NOTIFY payload limit. The actual
// content (message rows, channel rows) lives in the database; this is
// mostly a routing pointer, with one exception: Kind="channel" events
// carry the full ChannelSummary so receivers don't have to query to
// render the sidebar entry.
type Event struct {
	// Kind discriminates: "message", "presence", "friend", "channel",
	// "prefs", "kp_low" (phase 11c-5: KeyPackage low-stock push; UserID
	// is the device owner to notify), "message_deleted" (phase 26: a
	// message was soft-deleted; reuses the message fields MessageID, TS,
	// ChannelID and is published per-channel via PublishMessageWithTx --
	// receivers fetch the now-tombstoned row and push message_deleted).
	// "message_edited" (phase 37-2: a message's body was replaced in place;
	// same message fields and same per-channel publish as message_deleted,
	// and likewise a routing pointer -- receivers re-fetch the row so
	// concurrent edits converge on whatever the last write stored).
	// "reaction" (phase 37-4: UserID's emoji set for MessageID changed;
	// also per-channel, also a routing pointer -- receivers re-read that one
	// row, and an ABSENT row means the user cleared their reactions).
	// "governance" (gov-1b-1: a proposal/mode change; UserID is the
	// recipient member, FriendKind the sub-kind, and the
	// GovernanceEventPayload JSON rides the ChannelEventPayload slot).
	// "read" (33-1: UserID's read cursor for ChannelID moved; a routing
	// pointer only -- receivers re-read the cursor from the store).
	// "thread_read" (42-4: same as "read" one level down -- UserID's cursor
	// for ThreadID moved. Also a routing pointer; receivers re-read it).
	// "typing" (43-3: UserID is composing in ChannelID. The one kind that is
	// NOT a routing pointer and references no row at all -- it carries its
	// whole meaning, is published per-channel WITHOUT a transaction via
	// PublishEphemeral, and is delivered to every member EXCEPT UserID).
	// "call" (149-2: a ring frame for one user. UserID is the recipient, the
	// finished frame rides the ChannelEventPayload slot, and SenderConnID is
	// the one connection that does not get it. Published on chalk_global).
	Kind string `json:"k"`

	// Message fields (Kind="message"). MessageID and TS together
	// identify a row in the partitioned messages table.
	MessageID      uuid.UUID `json:"m,omitempty"`
	TS             time.Time `json:"t,omitempty"`
	ChannelID      uuid.UUID `json:"c,omitempty"`
	SenderDeviceID uuid.UUID `json:"s,omitempty"`

	// SenderConnID is the per-conn UUID of the sender's WebSocket
	// connection (Conn.ID). Phase 09a step 3: receivers suppress the
	// echo by connID rather than deviceID so multiple tabs of the
	// same device coexist (each tab has a unique connID).
	//
	// Carried as a string because pubsub doesn't import internal/server
	// and connID is generated server-side via uuid.New().String().
	// Empty string when the sender isn't a connection (e.g. presence
	// or friend events that didn't originate from a WebSocket send).
	SenderConnID string `json:"sc,omitempty"`

	// ClientMsgID carries the sender's optimistic idempotency key (a UUID)
	// for Kind="message" so the echo builder can put it back in the pushed
	// MessagePayload. The originating client matches it to its optimistic
	// row and replaces it instead of duplicating (matters on reconnect,
	// where per-conn echo-suppression misses the sender's new conn). Small
	// (a UUID) so it stays well under the 8000-byte NOTIFY cap. Empty for
	// non-message events and for older clients.
	ClientMsgID string `json:"cmi,omitempty"`

	// Presence, friend, and channel fields.
	//   UserID:
	//     For Kind="presence", the user whose aggregated state changed.
	//     For Kind="friend",   the recipient (whose local devices
	//                          should be notified).
	//     For Kind="channel",  the recipient (a member of the channel).
	//   FriendKind:
	//     For Kind="friend",   one of "request_received", "accepted",
	//                          "declined", "removed".
	//     For Kind="channel",  one of "added", "removed".
	//   FromUserID:
	//     For Kind="friend",   the other party.
	//                          Unused for "presence" and "channel".
	UserID     uuid.UUID `json:"u,omitempty"`
	FriendKind string    `json:"fk,omitempty"`
	FromUserID uuid.UUID `json:"f,omitempty"`

	// ChannelEventPayload is the JSON-encoded proto.ChannelSummary
	// for Kind="channel" events. Pubsub doesn't import proto (cycle),
	// so we carry it as opaque bytes; the receiver in server.go
	// decodes into proto.ChannelEventPayload.
	ChannelEventPayload json.RawMessage `json:"cp,omitempty"`

	// ThreadID identifies the thread for Kind="thread_read" (42-4). A thread's
	// id is its head message's id, so this is unique on its own; ChannelID
	// rides along too because the push names both.
	ThreadID uuid.UUID `json:"th,omitempty"`

	// InstanceID tags which chalkd published this. Informational.
	InstanceID string `json:"i,omitempty"`
}

// Encode serializes the event for NOTIFY. Returns an error if the
// encoded payload exceeds Postgres' NOTIFY limit (we check at 7800
// bytes with safety margin; Postgres rejects at 8000).
func (e Event) Encode() ([]byte, error) {
	b, err := json.Marshal(e)
	if err != nil {
		return nil, fmt.Errorf("encode event: %w", err)
	}
	if len(b) > 7800 {
		return nil, fmt.Errorf("event payload too large: %d bytes", len(b))
	}
	return b, nil
}

// PublishWithTx emits a NOTIFY on chalk_global inside an existing
// transaction. Use this for presence, friend, and channel-event
// notifications. Per-channel message events use PublishMessageWithTx
// (see channel_topics.go).
//
// NOTIFY is delivered at COMMIT; the row(s) referenced in the event
// MUST be inserted/updated by the same transaction.
func PublishWithTx(ctx context.Context, tx pgx.Tx, ev Event) error {
	payload, err := ev.Encode()
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `SELECT pg_notify($1, $2)`, Channel, string(payload))
	if err != nil {
		return fmt.Errorf("pg_notify: %w", err)
	}
	return nil
}
