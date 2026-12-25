# Phase 163 — block: a user blocks another user

This phase lets a user block another user in the client, and makes a block act on messages and push notifications. This document is the plan and the slice record.

**Status:** built, not yet released (2026-12-25). Slices 163-1 and 163-2 are committed. Slice 163-3 (collapse and in-app notifications) is built, and the commit is open. Manual checks and the open points below remain.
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
| 163-1 | Server: refuse a DM send from the blocked user, drop the push to a blocker, and tests. | committed |
| 163-2 | Client: the block and unblock actions in the three places, the blocked list from `blocked` in `friend_list_ack`, and the friend-remove fix. | committed |
| 163-3 | Client: collapse messages from blocked users with "show", and stop the in-app notifications (sound and banner) from blocked users. | built, 2026-12-25, not committed |

### 163-1 Server

Built and committed on 2026-12-25.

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

### 163-2 Client actions

Built and committed on 2026-12-25.

- `web/src/state/types.ts` and `web/src/state/reducer.ts`:
  - `AppState.blocked` holds the users that the signed-in user blocked. It comes from `blocked` in `friend_list_ack`. The server lists only the blocks that the caller made.
  - `friends_loaded` carries `blocked`. If the field is absent, the reducer keeps the last list.
  - The action `message_send_refused` drops the pending row with the given `client_msg_id` from every channel feed and every thread list.
- `web/src/chat/message-menu.ts` and `web/src/components/MessageMenu.tsx`: the item `block` (label "block sender...") comes after `report`, below the rule.
- `web/src/components/MessageList.tsx` and `web/src/components/ThreadPanel.tsx`: the props `onBlockSender` and `blockedUserIDs`. The item shows for the message of another user, if the sender user ID is known and the sender is not blocked. Slice 163-3 also uses `blockedUserIDs`.
- `web/src/components/Sidebar.tsx`: a "block..." button in the roster name menu. Right-click or long press opens the menu for a friend.
- `web/src/components/FriendsPanel.tsx`: a "blocked" tab with an unblock action. The directory in the "add" tab shows "blocked" for a blocked user.
- `web/src/components/App.tsx`:
  - `handleFriendBlock` and `handleFriendUnblock` send `friend_block` and `friend_unblock` with `user_id`, and then load the friend list again.
  - `handleFriendRemove` sends `user_id`. Before, it sent `other_user_id`, the server answered `bad_payload`, and a remove never worked (phase 59 onward).
  - On the error `dm_blocked` for a pending send, the client drops the retry and dispatches `message_send_refused`. It also shows a notice above the composer and loads the friend list again. The notice is session-scoped and the user can dismiss it.

Decisions:

- A block needs a confirmation. The dialog says what a block does. An unblock needs none, because it restores nothing and the friendship stays ended.
- The "blocked" tab shows only if the list is not empty or the tab is open. A user who never blocked anyone sees no empty tab.
- The item "block sender..." does not show for a user who is already blocked.
- A refused DM send drops its row and shows a notice. The blocked user gets no event when the block is made, so their client showed the blocker as a friend until the refused send. The reload of the friend list after `dm_blocked` fixes this.

Verified with the type check, the web tests, the build, the Go checks, and a browser probe against the dev stack. The probe checked these points:

- The roster name menu offers block.
- After a block from the message menu, the item is gone.
- The blocked list names the user.
- The directory shows "blocked".
- The friendship ended.
- A DM send from the blocked user shows the notice, and the row disappears.
- An unblock empties the list, and a DM send works after it.
- The two users can become friends again.
- A remove removes the friend.

Not verified: the phone sheet, and the long press on the roster.

### 163-3 Collapse and notifications

Built on 2026-12-25, not committed.

- `web/src/components/MessageList.tsx`: a row is collapsed if all of these are true:
  - The message is not deleted.
  - The sender user ID is in `blockedUserIDs`.
  - The user did not select "show" for this row.
- A collapsed row shows "message from a blocked user" and a "show" button, and not the body. It shows no GIF, code card, link preview, attachments, or edited marker. While a row is collapsed, the client does not fetch or decrypt its attachments. Reactions and the thread indicator stay.
- "show" reveals one row. The local state `revealed` holds the revealed rows. It is not stored, so the next visit collapses the row again.
- The last-reply preview in the thread indicator is hidden if a blocked user wrote the last reply.
- `web/src/theme.css`: the classes `.chalk-message-blocked` and `.chalk-message-blocked-show`.
- `web/src/notify/rules.ts`: `fromBlockedSender(ev, blocked)` reports whether the event names a sender who is blocked.
- `web/src/components/App.tsx`: the consumer of the notification bus drops such an event before the rules run. A message, reaction, or mention from a blocked user gives no sound, no OS banner, and no title blink. `blockedRef` mirrors `blockedUserIDs` for this long-lived subscription.
- The block confirmation in `App.tsx` also says that channel messages collapse, and that no sounds or notifications come from the blocked user.
- `web/src/notify/rules.test.ts`: a test of `fromBlockedSender`.

Verified with the type check, 2341 web tests, the build, the Go checks, and a browser probe against the dev stack with 16 checks. The probe checked these points, and the points of slice 163-2:

- The channel row of the blocked sender is collapsed.
- "show" reveals the row.
- A new message from the blocked sender arrives collapsed.
- Rows show normally after an unblock.

Not verified: the stop of sound and banner in a browser (only `fromBlockedSender` has a test), and the phone layout of the collapsed row.

## Open questions

These points are not decided.

- The conversation list and the sidebar previews show the newest message of a blocked user. Their unread counts include it.
- Search results show the messages of a blocked user uncollapsed.
- The blocked user does not get an event when the block is made. Their client shows the blocker as a friend until it loads the friend list again. It does so after a refused DM send, on reconnect, and on reload.

- A blocked user who shares a channel with the blocker can still add the blocker to another channel with `add_member`. That frame has no friend check.
- The server refuses sends in an existing DM only. Edits and reactions in a DM are not refused.
- A block of a user who is in no channel with the blocker has no visible effect, other than the refused friend requests.

## Threat-model note

The blocked user learns of the block when a DM send fails with `dm_blocked`, or when a friend request fails with `friendship_blocked`. The block is not a secret from the blocked user. The blocker's client collapses the messages, and the server does not read them.
