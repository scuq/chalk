# Phase 163 — block: a user blocks another user

This phase lets a user block another user in the client, and makes a block act on messages and push notifications. This document is the plan and the slice record.

**Status:** in progress (2026-12-25). Slice 163-1 (server) is built and not committed. Slices 163-2 and 163-3 (client) are not started.
**Tags:** `#block` → `tools/where.sh -g block`

## The problem

Apple guideline 1.2 expects an app with user-generated content to give a way to block abusive users. [../app-store.md](../app-store.md) lists the missing block button as open. The owner decided on 2026-12-25 to build it.

The server already stores a block and handles the frames `friend_block` and `friend_unblock`. The web client never sends them. The server part acts on friendship only, so a block does little for a user who shares a channel with the abuser.

## What a block does today

A block is a row of `friendships` with the status `blocked` (migration 0007). Column `user_a` is the blocker and column `user_b` is the blocked user. A block works in one direction only.

`Block` in `internal/friends/store.go` removes the accepted friendship and any pending request between the two users, in both directions. After that:

- A friend request fails in both directions with the error `friendship_blocked`.
- Presence, a call ring, and the creation of a new DM or channel with the blocked user fail, because they need accepted friends.
- The blocked user gets no event.

Before this phase a block did not touch these things:

- Messages in a channel that the two users share.
- A send in an existing DM.
- Push notifications.

## The design

Decisions of the owner, 2026-12-25:

- Messages from a blocked user in a shared channel collapse in the client of the blocker. The row becomes one line with a "show" action. The client does this, because the server cannot read a body. Other members of the channel are not affected.
- In an existing DM the server refuses a send from the blocked user, with the error `dm_blocked`. This shows the block to the blocked user. In a DM this is unavoidable, and the owner accepted it.
- A push notification from a blocked user does not reach the blocker.
- A user can block and unblock from three places:
  - The message menu, with "block sender".
  - A "blocked" list in the friends panel, with an unblock action.
  - The roster name menu.
- The friend-remove bug is fixed in this phase. The client sends `other_user_id` and the server reads `user_id`, so a remove never worked.

## Rejected

- Hide all messages of a blocked user. The channel then reads as answers to nobody.
- Accept the DM sends and do not deliver them. This hides the block, but it leaves a stored history that the blocker never reads, and it needs more server logic.
- A server-side filter of channel messages. The server is a blind relay, and the other members must still see the messages.

## Slices

| Slice | What | Status |
| --- | --- | --- |
| 163-1 | Server: refuse a DM send from the blocked user, drop the push to a blocker, and tests. | built, 2026-12-25, not committed |
| 163-2 | Client: the block and unblock actions in the three places, the blocked list from `blocked` in `friend_list_ack`, and the friend-remove fix. | not started |
| 163-3 | Client: collapse messages from blocked users with "show", and stop the in-app notifications (sound and banner) from blocked users. | not started |

### 163-1 Server

Built on 2026-12-25, not committed.

- `internal/store/blocks.go`: two queries.
  - `DMRecipientBlocked(channelID, sender)` reports whether the channel is a DM and its other member has blocked the sender. It runs one query on every send in a channel.
  - `BlockersOf(blocked, among)` returns the users in `among` who have blocked `blocked`.
- `internal/proto/frames.go`: the error code `ErrCodeDMBlocked` (`dm_blocked`).
- `internal/server/ws.go`: `handleSend` calls `DMRecipientBlocked` after the membership check. It answers `dm_blocked` for a blocked sender. If the query fails, it answers `internal`.
- `internal/server/push_dispatch.go`: the interface `pushData` has the method `blockers`. `dispatch` drops the offline members who blocked the sender, before the lookup of subscriptions. If the read fails, `dispatch` logs and sends no push. This is the same as for the reads of members and presence.
- Tests:
  - `TestBlocks` in `internal/store/blocks_test.go`: a DM refuses the blocked sender only, and not the blocker. A channel that is not a DM refuses nobody. `BlockersOf` keeps the direction and handles an empty input.
  - `TestPushDispatchSkipsBlocker` in `internal/server/push_dispatch_test.go`.
  - `TestFriendBlockLifecycle` in `test/integration/friend_block_test.go`: request, accept, block, and unblock. The two database tests skip without a database.

## Open questions

These points are not decided.

- A blocked user who shares a channel with the blocker can still add the blocker to another channel with `add_member`. That frame has no friend check.
- The server refuses sends in an existing DM only. Edits and reactions in a DM are not refused.
- A block of a user who is in no channel with the blocker has no visible effect, other than the refused friend requests.

## Threat-model note

The blocked user learns of the block when a DM send fails with `dm_blocked`, or when a friend request fails with `friendship_blocked`. The block is not a secret from the blocked user. The blocker's client hides the messages, and the server does not read them.
