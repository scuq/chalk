package server

// 161-2: announce a deleted user account to the other members
// (docs/phases/PHASE-161-ACCOUNT.md). The pushes follow the tail of
// handleRemoveMember in ws.go and NotifyGuestJoined in hub_kick.go.

import (
	"context"
	"time"

	"github.com/scuq/chalk/internal/proto"
	"github.com/scuq/chalk/internal/store"
)

// AnnounceAccountDeletion tells the other members about the result ad of a
// user deletion, after the deletion committed. Wired into auth.HTTPDeps as
// OnAccountDeleted. It is best-effort: it logs a failure and goes on, and the
// deletion stands. It uses its own context with a 15 s limit, because it runs
// after the HTTP response path and not under the request.
//
// If the server has no WebSocket handler or no store, it only closes the
// connections of the guests of the purged channels. Otherwise it does these
// steps:
//
//   - For each channel in ad.Purged, announce the purge: a channel_event
//     "deleted" to the members at purge time, and the guest connections close
//     with the room-expired error, as when an ephemeral room ends.
//   - If voice is on, for each row in ad.VoiceLeft, push a voice "left" to
//     the members of the room and delete the voice scratch of the room.
//   - For each channel in ad.Left, push a channel_event "member_removed" to
//     the remaining members and "rotate_needed" to channels.created_by. For
//     a channel that passed to a new owner, created_by is already the new
//     owner. The summary carries the new created_by, so no separate event
//     tells the new owner.
func (s *Server) AnnounceAccountDeletion(ad store.AccountDeletion) {
	// No WebSocket handler: nobody to tell. Close the guests of the purged
	// channels, so they do not stay in a room that no longer exists.
	if s.wsh == nil || s.store == nil {
		if s.hub != nil {
			for _, p := range ad.Purged {
				for _, g := range p.Stats.GuestIDs {
					s.hub.CloseConnsForUser(g.String(), errRoomExpired)
				}
			}
		}
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	// Purged channels: the members get "deleted", the guests are closed.
	for _, p := range ad.Purged {
		s.wsh.announcePurge(ctx, p.ChannelID, p.Stats)
	}

	// The store deleted the voice rows of the user, so the disconnect path
	// cannot find them. Push "left" here.
	if s.wsh.cfg.Voice.Enabled {
		for _, p := range ad.VoiceLeft {
			s.wsh.pushVoiceToMembers(ctx, p.ChannelID, "left", proto.VoiceParticipantLeftPayload{
				ChannelID: p.ChannelID.String(),
				UserID:    p.UserID.String(),
				DeviceID:  p.DeviceID.String(),
			})
			s.wsh.purgeVoiceScratch(ctx, p.ChannelID)
		}
	}

	// Channels that stay: the remaining members get the new roster, and the
	// owner gets the request to rotate the key.
	for _, cid := range ad.Left {
		ch, err := s.store.GetChannel(ctx, cid)
		if err != nil {
			s.logger.Printf("account deleted push: load channel %s: %v", cid, err)
			continue
		}
		remaining, err := s.store.ListMembersForChannel(ctx, cid)
		if err != nil {
			s.logger.Printf("account deleted push: list members of %s: %v", cid, err)
			continue
		}
		summary := s.wsh.channelEventSummary(ctx, ch, remaining)
		for _, m := range remaining {
			if err := s.wsh.publishChannelEvent(ctx, m, cid, "member_removed", summary); err != nil {
				s.logger.Printf("account deleted push member_removed to %s: %v", m, err)
			}
		}
		if ch.CreatedBy != nil {
			if err := s.wsh.publishChannelEvent(ctx, *ch.CreatedBy, cid, "rotate_needed", summary); err != nil {
				s.logger.Printf("account deleted push rotate_needed to %s: %v", *ch.CreatedBy, err)
			}
		}
	}
}
