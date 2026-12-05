# Phase 148 — end a temporary room early

This phase lets the owner of a temporary room end it before its timer runs out. The four slices are built. Slice 148-4 is not committed. This document is the plan and the record of the slices.

**Status:** built, four slices (148-1 to 148-4). Browser checks open.
**Tags:** `#ephemeral` → `tools/where.sh -g ephemeral`

## The problem

A temporary room is an ephemeral voice channel (phases 80 and 130). It has a non-NULL `channels.expires_at`.
Before this phase, a temporary room ended in one of two ways:

- The expiry janitor deleted it after `expires_at`.
- The operator ran `chalkctl ephemeral purge`.

The owner had no way to end the room sooner.
No user-facing delete exists for any channel.

## The design

The owner of a temporary room sends one new frame, `ephemeral_end`. The server answers with `ephemeral_end_ack`.

The server handler is `handleEphemeralEnd` in `internal/server/ephemeral_ws.go`.

1. It calls `requireEphemeralOwner`. The call fails if ephemeral rooms are off, if the channel is not temporary, or if the caller is not the owner.
2. It calls `store.PurgeChannel` at once. This is the hard delete that the janitor runs: messages, attachments, guests, invites, and keys.
3. It logs the end, sends the ack, and calls `announcePurge`.

`announcePurge` is the aftermath that the janitor ran since 80-14. Phase 148 moved it out of the janitor, so both paths share it:

- Every real member gets a `channel_event` with kind `deleted`.
- Every guest connection closes with `errRoomExpired`. The guest client matches that text and shows its "room has ended" screen. An early end looks the same to a guest as an expiry.

The client shows a button "✕ end room now" in the members panel, next to the guest-links button. It shows only to the owner.
The button opens a confirmation dialog "End this room now?". The room leaves the UI through the existing `deleted` event handling. The client does not delete it ahead of the server.

The server is a blind relay and the end needs no key. No client crypto changes.

### Rejected

- Anyone in the room can end it. The owner chose owner only. It matches the management of guest links.
- Set `expires_at` to now and wait for the janitor. This is the approach of the `chalkctl` command. The janitor runs once a minute. The owner expects the room gone at once, and a guest would stay in the call until the next sweep.
- Empty the room with `RemoveMember`. `PHASE-80-EPHEMERAL.md` already argues against it: `RemoveMember` sets `rotation_pending`, and that starts a key-rotation warning for a room that is about to be deleted.
- A general delete for permanent channels. This is out of scope.

## Slices

1. 148-1 (built): the server. The frame pair, `handleEphemeralEnd`, `announcePurge`, the janitor change, and `ephemeral_end` in the guest-denied list of `guest_fence_test.go`.
2. 148-2 (built): the client. The frame types in `proto.ts`, the `onEndRoom` prop and button in `MembersPanel.tsx`, and the confirmation dialog and its state in `App.tsx`.
3. 148-3 (built): the WebSocket integration tests in `test/integration/ephemeral_end_test.go`. `startTestServerWith` in `ws_test.go` lets a test pass its own WebSocket configuration.
4. 148-4 (built, not committed): the add-member path. It adds an add-member icon button in the channel header. It also adds the `startAddingNonce` and `onAddFriend` props of `MembersPanel.tsx`, and the `.chalk-channel-add` rule in `theme.css`. It also changes the invite guests button to the `GuestLinkIcon` and adds the end room icon button.

### Slice 148-4: add a member from the header

Problem: a test of the temporary room showed that adding a member was hidden. The only path was the lock icon (the encryption indicator), then the members panel, then "+ add member" at the bottom.

Design:

- The channel header has an add-member icon button, a person with a plus, beside the mode badge and the encryption indicator. It shows on every channel that is not a DM and whose governance mode is not `democratic`.
- The button adds 1 to `membersAddNonce` in `App.tsx` and opens the members panel. The panel opens the friend picker when it sees a non-zero change of `startAddingNonce`. It also leaves any verify view.
- A click on the encryption indicator and the close of the panel set the nonce to 0. The panel mounts again on open, so any other way to open it starts with the picker closed.
- If the user has no friend left to add, the picker shows a "+ add a friend" button. It opens the friends panel on its "add" tab.
- The invite guests button (130-4) is an icon too. It is the `GuestLinkIcon`, a chain link, at 14px with the same rule as the add-member button. Its title and aria-label "invite guests" stay. The order in the header is the crown, the lock, add member, invite guests, and end. The owner asked that the header use icons, like the crown and the lock.
- The end room button is the `EndRoomIcon`, a power symbol, at 14px with the same rule. It has the error colour, also on hover and focus, because it is destructive. It shows only to the owner of a temporary room, after the invite guests icon. Its title is "end this room now and delete it for everyone" and its aria-label is "end room now". It calls `openEndRoom`, so it opens the same confirmation "End this room now?" as the members panel button. The owner asked for it next to the other icons.
- The button is the `AddFriendIcon` at 14px and the stroke of the mode badge icon, with the accent colour and no border. The button has the aria-label "add member". The owner asked for an icon that matches the other header icons.

Rejected:

- The button only in temporary rooms. The owner chose every channel that is not a DM.
- The text button "+ add member" with an accent border. The owner asked for an icon that matches the other header icons.
- The button in a `democratic` channel. There an add goes through a vote, and the server refuses a unilateral add.
- The text button "⚷ invite guests". The owner asked for icons in the header.
- A new phase number. The owner chose slice 148-4.

## Tests

- `guest_fence_test.go` checks that a guest cannot send `ephemeral_end`.
- `internal/store/channel_purge_test.go` already covers `PurgeChannel`.
- `test/integration/ephemeral_end_test.go` runs the handler against a real server and PostgreSQL:
  - A member who is not the owner gets `not_channel_creator`.
  - A user who is not a member gets `not_a_member`.
  - The owner of a permanent channel gets `not_ephemeral`.
  - An unknown channel ID gets `channel_not_found`.
  - With ephemeral rooms off, the frame gets `ephemeral_disabled`.
  - When the owner ends a room, the owner gets `ephemeral_end_ack`, and the owner and a second member get `channel_event` with kind `deleted`.
  - A guest connection closes with the reason "room expired". The channel and the guest user row are gone afterwards.
- These tests need only `CHALK_TEST_PGURL`. They create their own users, so they need no seeded fixtures.
- A mutation check confirmed that the end-by-owner test fails when the handler skips `announcePurge`.

## Manual checklist (open)

1. As the owner of a temporary room, connect a guest through a guest link. Add a second member.
2. As the owner, open the members panel, select "✕ end room now", and confirm.
3. Make sure that the room disappears for the owner and for the second member.
4. Make sure that the guest sees the "room has ended" screen.
5. Make sure that the guest link no longer works.
6. As a member who is not the owner, check that the members panel has no end room button.
7. On the phone layout, check that the members panel shows the button.
8. On the phone layout, make sure that the add-member icon and invite guests icon do not crowd the room name in the header.
9. In a channel that is not a DM and not `democratic`, select the add-member icon in the header. Make sure that the members panel opens with the friend picker open.
10. Open the members panel through the encryption indicator. Make sure that the friend picker is closed.
11. With no friend left to add, make sure that "+ add a friend" opens the friends panel on its "add" tab.
12. In a `democratic` channel and in a DM, make sure that the header has no add-member icon.
13. As the owner of a temporary room, make sure that the header shows a link icon and no text "invite guests". Select it. Make sure that the guest links dialog opens.
14. Make sure that the icon order in the header is the crown, the lock, add member, the link, and the end icon.
15. As the owner of a temporary room, make sure that the header shows the end icon. As a member who is not the owner, make sure that it is not there.
16. Select the end icon and confirm. Make sure that the room ends.
17. Select the end icon and cancel. Make sure that the room stays.
