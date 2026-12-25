package store

// 161-1: deletion of a user account (docs/phases/PHASE-161-ACCOUNT.md).
//
// One routine, deleteUserTx, serves two callers: the admin purge (PurgeUser,
// admin.go) and, from slice 161-2, the self-service deletion. The routine
// only changes the database and returns what it did. The caller announces the
// result to the other members after the transaction commits.

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// An AccountDeletion reports what the deletion of one user changed. It embeds
// the identity of the deleted user, so the caller can still name the user
// after the row is gone. Purged does not overlap Left or HandedOver.
// Every channel in HandedOver is also in Left.
//
//   - Left holds the non-DM channels that still exist after the user left.
//     This includes the channels in HandedOver. Their key wraps for the user
//     are deleted, and a key rotation is pending.
//   - HandedOver holds the channels that the user owned and that passed to
//     another member.
//   - Purged holds the channels that the deletion removed: every DM of the
//     user, and every owned channel that had no non-guest member left.
//   - VoiceLeft holds the voice_participants rows of the user that the
//     deletion removed (161-2). The rows of purged channels are not in it,
//     because they went with the channel. The caller uses it to push a voice
//     "left" to the room.
type AccountDeletion struct {
	PurgedUser
	Left       []uuid.UUID
	HandedOver []OwnerHandover
	Purged     []PurgedChannel
	VoiceLeft  []VoiceParticipant
}

// An OwnerHandover records that the owner role of ChannelID passed to the
// user NewOwner.
type OwnerHandover struct {
	ChannelID uuid.UUID
	NewOwner  uuid.UUID
}

// A PurgedChannel is a channel that a user deletion removed. Stats holds the
// counts and the member snapshot of the purge, taken before the delete.
type PurgedChannel struct {
	ChannelID uuid.UUID
	Stats     PurgeChannelStats
}

// A heldMembership is one channel of the user that is being deleted, with the
// role of the user in it and the DM flag of the channel.
type heldMembership struct {
	channelID uuid.UUID
	role      string
	isDM      bool
}

// deleteUserTx hard-deletes the user userID in the transaction tx and returns
// what it changed. It does not commit.
//
// It returns ErrNotFound if the user does not exist, and ErrCannotModifyAdmin
// if the user is the instance admin. Before the delete of the user row it does
// these steps for each channel of the user:
//
//   - DM: purge the channel for both sides.
//   - Non-DM channel with the role owner: pass the channel to the next
//     member, or purge it if no non-guest member is left.
//   - Every non-DM channel that remains: delete the key wraps of the user
//     and mark the channel for key rotation.
//
// Then it deletes the voice_participants rows of the user and returns them in
// VoiceLeft (161-2), and then it deletes the user row.
//
// Messages and attachments of the user stay in the kept channels. The
// cascade from the devices table sets messages.sender_device_id to NULL.
//
// The routine locks the user row, and then the channels in id order, with
// FOR UPDATE OF c. A fixed order stops two deletions from waiting for each
// other. If a membership is added after the channels are locked, the final
// delete of the user row fails and the transaction rolls back.
func deleteUserTx(ctx context.Context, tx pgx.Tx, userID uuid.UUID) (AccountDeletion, error) {
	var ad AccountDeletion
	var role string
	err := tx.QueryRow(ctx,
		`SELECT id, username::text, display_name, email::text, role
		   FROM users WHERE id = $1 FOR UPDATE`,
		userID,
	).Scan(&ad.UserID, &ad.Username, &ad.DisplayName, &ad.Email, &role)
	if errors.Is(err, pgx.ErrNoRows) {
		return AccountDeletion{}, ErrNotFound
	}
	if err != nil {
		return AccountDeletion{}, fmt.Errorf("lookup user: %w", err)
	}
	if role == "admin" {
		return AccountDeletion{}, ErrCannotModifyAdmin
	}

	rows, err := tx.Query(ctx,
		`SELECT cm.channel_id, cm.role, c.is_dm
		   FROM channel_members cm
		   JOIN channels c ON c.id = cm.channel_id
		  WHERE cm.user_id = $1
		  ORDER BY cm.channel_id
		    FOR UPDATE OF c`,
		userID,
	)
	if err != nil {
		return AccountDeletion{}, fmt.Errorf("list memberships: %w", err)
	}
	var held []heldMembership
	for rows.Next() {
		var m heldMembership
		if err := rows.Scan(&m.channelID, &m.role, &m.isDM); err != nil {
			rows.Close()
			return AccountDeletion{}, fmt.Errorf("list memberships: %w", err)
		}
		held = append(held, m)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return AccountDeletion{}, fmt.Errorf("list memberships: %w", err)
	}

	for _, m := range held {
		// A DM must keep exactly two members (check_dm_cardinality, 0010), so
		// a DM cannot survive the user. Purge it for both sides.
		if m.isDM {
			st, err := purgeChannelTx(ctx, tx, m.channelID)
			if err != nil {
				return AccountDeletion{}, err
			}
			ad.Purged = append(ad.Purged, PurgedChannel{ChannelID: m.channelID, Stats: st})
			continue
		}
		// Owner authority is read from channel_members.role and from
		// channels.created_by, so both move to the next member. The order is
		// the role admin first, then joined_at, then user_id. Guests never
		// inherit a channel.
		if m.role == "owner" {
			var next uuid.UUID
			err := tx.QueryRow(ctx,
				`SELECT cm.user_id
				   FROM channel_members cm
				   JOIN users u ON u.id = cm.user_id
				  WHERE cm.channel_id = $1
				    AND cm.user_id <> $2
				    AND u.guest_channel_id IS NULL
				  ORDER BY (cm.role = 'admin') DESC, cm.joined_at, cm.user_id
				  LIMIT 1`,
				m.channelID, userID,
			).Scan(&next)
			// No non-guest member is left, so nobody can own the channel.
			// Purge it with its guests.
			if errors.Is(err, pgx.ErrNoRows) {
				st, err := purgeChannelTx(ctx, tx, m.channelID)
				if err != nil {
					return AccountDeletion{}, err
				}
				ad.Purged = append(ad.Purged, PurgedChannel{ChannelID: m.channelID, Stats: st})
				continue
			}
			if err != nil {
				return AccountDeletion{}, fmt.Errorf("pick next owner: %w", err)
			}
			if _, err := tx.Exec(ctx,
				`UPDATE channel_members SET role = 'owner'
				  WHERE channel_id = $1 AND user_id = $2`,
				m.channelID, next,
			); err != nil {
				return AccountDeletion{}, fmt.Errorf("hand over owner role: %w", err)
			}
			if _, err := tx.Exec(ctx,
				`UPDATE channels SET created_by = $2 WHERE id = $1`,
				m.channelID, next,
			); err != nil {
				return AccountDeletion{}, fmt.Errorf("hand over channel: %w", err)
			}
			ad.HandedOver = append(ad.HandedOver, OwnerHandover{ChannelID: m.channelID, NewOwner: next})
		}
		// The user leaves a channel that stays. Delete the key wraps at all
		// versions and mark the channel for rotation from the current key
		// version, the same steps as RemoveMember (83-5).
		if _, err := tx.Exec(ctx,
			`DELETE FROM channel_keys WHERE channel_id = $1 AND recipient_id = $2`,
			m.channelID, userID,
		); err != nil {
			return AccountDeletion{}, fmt.Errorf("scrub key wraps: %w", err)
		}
		if _, err := tx.Exec(ctx,
			`UPDATE channels
			    SET rotation_pending = TRUE,
			        rotation_due_from = current_key_version
			  WHERE id = $1`,
			m.channelID,
		); err != nil {
			return AccountDeletion{}, fmt.Errorf("mark rotation: %w", err)
		}
		ad.Left = append(ad.Left, m.channelID)
	}

	// 161-2: delete the voice rows here and keep them. The cascade of the
	// user row would remove them without a trace, and after the commit
	// nothing could find them to push "left".
	vrows, err := tx.Query(ctx,
		`DELETE FROM voice_participants
		  WHERE user_id = $1
		  RETURNING channel_id, user_id, device_id, conn_id, joined_at, muted, video_on, screen_on, deafened`,
		userID,
	)
	if err != nil {
		return AccountDeletion{}, fmt.Errorf("evict voice: %w", err)
	}
	ad.VoiceLeft, err = scanVoiceParticipants(vrows)
	vrows.Close()
	if err != nil {
		return AccountDeletion{}, fmt.Errorf("evict voice: %w", err)
	}

	tag, err := tx.Exec(ctx, `DELETE FROM users WHERE id = $1`, userID)
	if err != nil {
		return AccountDeletion{}, fmt.Errorf("delete user: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return AccountDeletion{}, ErrNotFound
	}
	return ad, nil
}
