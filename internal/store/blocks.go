package store

// 163-1: what a block does outside the friends list
// (docs/phases/PHASE-163-BLOCK.md).
//
// A block is a row of friendships with the status blocked. Column user_a is
// the blocker and column user_b is the blocked user. The two queries here let
// the send path and the push dispatcher act on that row.

import (
	"context"

	"github.com/google/uuid"
)

// DMRecipientBlocked reports whether channelID is a direct message and its
// other member has blocked sender.
// It returns false for a channel that is not a direct message.
// It runs one query. The send path calls it for every send in a channel.
func (s *Store) DMRecipientBlocked(ctx context.Context, channelID, sender uuid.UUID) (bool, error) {
	var blocked bool
	err := s.Pool.QueryRow(ctx,
		`SELECT EXISTS (
		   SELECT 1
		     FROM channels ch
		     JOIN channel_members cm ON cm.channel_id = ch.id AND cm.user_id <> $2
		     JOIN friendships f ON f.user_a = cm.user_id AND f.user_b = $2 AND f.status = 'blocked'
		    WHERE ch.id = $1 AND ch.is_dm
		 )`,
		channelID, sender,
	).Scan(&blocked)
	return blocked, err
}

// BlockersOf returns the users in among who have blocked the user blocked.
// A block works in one direction only.
// A user who is blocked by the user blocked is not in the result.
// If among is empty, BlockersOf returns an empty map and runs no query.
func (s *Store) BlockersOf(ctx context.Context, blocked uuid.UUID, among []uuid.UUID) (map[uuid.UUID]bool, error) {
	out := map[uuid.UUID]bool{}
	if len(among) == 0 {
		return out, nil
	}
	rows, err := s.Pool.Query(ctx,
		`SELECT user_a FROM friendships
		  WHERE status = 'blocked' AND user_b = $1 AND user_a = ANY($2)`,
		blocked, among,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var u uuid.UUID
		if err := rows.Scan(&u); err != nil {
			return nil, err
		}
		out[u] = true
	}
	return out, rows.Err()
}
