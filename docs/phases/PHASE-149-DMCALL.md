# Phase 149 — a call between two friends

This phase lets a user call one friend from the direct message (DM) with that friend. This document is the plan and the slice record. Slices 149-1 to 149-5 are built. No slice remains. The manual checks are open.

**Status:** built, pending the manual checks: 149-1 to 149-5 built. Slice 149-0 is this plan. No slice remains.
**Tags:** `#voice`, `#friends` → `tools/where.sh -g voice`

## The problem

Chalk has no way to call one friend.
Voice exists only as voice rooms (phase 30). A voice room is a WebRTC full mesh with a default cap of 5. Its signaling is sealed under the channel space key. The DTLS-SRTP fingerprints are signed by Ed25519 identity keys and verified before media. The voice section of `docs/threat-model.md` describes this.

A DM cannot be a voice channel:

- `CreateChannel` in the store refuses it with "a DM cannot be a voice channel".
- The WebSocket create handler refuses it.
- The database has no `CHECK` that forbids it.

Chalk also has no ring. It has no incoming-call concept, no ring frame, no ring sound category, and no call push. `PHASE-136-IOS.md` already says "chalk has no ring".

## The decisions

The owner made two decisions:

1. The call lives inside the DM, not in a separate room.
2. The first version rings in the app only. Push ringing comes later.

## The design

### A DM can hold a call

- The DM stays `channel_type` `text`. Its chat and its history do not change.
- The voice join in the store accepts a channel that is `voice` or that is a DM (`is_dm`).
- A DM has exactly two members. Membership caps the call at two.
- The engine is the same. The signaling is sealed under the space key of the DM. The fingerprint check is the same. No new crypto.
- A create of a DM with `channel_type` `voice` stays refused.

### Ringing is a thin, stateless relay

The client sends three new frames:

- `call_ring` carries a `channel_id`. The caller must be a member of that channel, and the channel must be a DM.
- `call_ring_cancel` means the caller gives up.
- `call_decline` means the callee refuses.

The server sends two new pushes:

- `call_incoming` carries the `channel_id`, the user id of the caller, a ring id, and an expiry. The server sends it to every connection of the other member.
- `call_ring_end` carries the ring id and a reason. The reason is `answered`, `declined`, `cancelled`, or `timeout`. The server sends it to both sides.

If the callee joins voice in that DM, the server sends `call_ring_end` with reason `answered` to the caller. It sends the same push to the other connections of the callee, so a second device stops ringing.

The server keeps no ring table in the database. The ring expires on the client after about 45 s. The frame carries the expiry. For more than one chalkd instance, the delivery uses the existing per-user publish path, as channel events do.

A guest can never send the new frames. The guest fence denies them by default, and the fence test names them.

### The threat model

The ring frames carry only the channel id and user ids. The server already learns both from `voice_join`. The frames carry no content. The server stays a blind relay for media and signaling.

### The sound

A new notify category `ring` joins the table, which then has 19 categories. `CUE_FOR` in `web/src/notify/themes.ts` maps `ring` to an existing cue of each theme. The client repeats the cue while the ring lasts.

The theme folders are untouchable (see `CLAUDE.md` and `docs/notification-sounds.md`). This phase adds no sound file and does not resample one. `themes.test.ts` holds the table and the folders together, so it must change with the table.

### The interface

- The DM header gets a call button. It is a phone icon in the header icon style of phase 148.
- The caller sees the call view of the DM in a "calling" state with the name of the friend and a cancel button. After the timeout it shows "no answer". After a decline it shows "declined".
- The callee sees an incoming-call card on top of any view, on desktop and on the phone. The card has an accept button and a decline button, and the ring plays. Accept joins the call in that DM and opens it.
- A callee who is already in a call still rings. Accept leaves the current call first.

## Rejected

- A temporary room for two people per call. It adds a room to the sidebar and a new key for each call. The DM already has the members, the key, and the history.
- A DM that changes to `channel_type` `voice`. It would stop being a text channel.
- A ring table in the database. A ring lives less than a minute. The server would hold state it does not need, and a crash would leave stale rings.
- New ring sound files. The themes are untouchable.

## Slices

Each slice is independently verifiable.

1. 149-0 (planned): this plan.
2. 149-1 (built, server): a DM can hold a call. The store voice join accepts `is_dm` and clamps a DM to two participants. `PurgeVoiceScratchIfEmpty` is unchanged on purpose: it checks `voice` only, so an emptied DM call never purges the chat of the DM. `TestJoinVoiceInDM` checks five cases. A DM join works. A third user gets `ErrVoiceRoomFull`. A plain text channel gets `ErrNotVoiceChannel`. A create with `IsDM` and `voice` stays refused. An emptied DM call does not purge the DM.
3. 149-2 (built, server): the ring frames and pushes, the membership and `is_dm` checks, the `answered` end, and the guest fence. The code is in `internal/proto/call.go` and `internal/server/call_ws.go`.
   - `call_ring` needs voice enabled, a member of the channel, and a DM. The two members must also still be accepted friends, because a DM can outlive a friendship. The errors are `voice_disabled`, `not_a_member`, `not_dm`, and `not_friends`.
   - The server pushes `call_incoming` to every connection of the other member and sends `call_ring_ack` with the ring id and the expiry. The ring lasts 45 s. The client enforces that time.
   - `call_ring_cancel` and `call_decline` send `call_ring_end` to the other member and to the other connections of the sender. The sending connection gets only the ack.
   - The `answered` end fires on the voice join that brings the room to two participants. The caller waits in the call while it rings, so the first join must not end the ring. The server sends `call_ring_end` with reason `answered` to both members, except the joining connection.
   - The server relays the ring id and does not check it. It keeps no ring table, and only the other member of the DM can receive the frame.
   - The push uses the event kind `call` on the global topic, so it reaches connections on other chalkd instances.
   - The guest fence test names the three frames.
   - Tests are in `test/integration/call_ring_test.go`: `TestCallRingDeclineCancelAnswer`, `TestCallRingRefusals`, and `TestCallRingVoiceDisabled`. They create their own users and need only `CHALK_TEST_PGURL`. A mutation check showed that a test fails if the answered hook or the friend check is removed.
4. 149-3 (built, client, caller side): the call button in the DM header, and the status strip of the ring above the chat of the DM. The code is in `web/src/voice/dm-call.ts`, `web/src/proto.ts`, `web/src/components/App.tsx`, `web/src/components/icons.tsx`, and `web/src/theme.css`.
   - `web/src/voice/dm-call.ts` holds the ring state of the caller as pure functions. The states are `ringing` (with the ring id and the expiry), `answered`, and `ended` (with the reason `no_answer`, `declined`, or `failed`). `onRingEnd` maps `answered` to `answered`, `declined` to an ended ring, and `cancelled` to no ring. A `cancelled` push comes from another device of the caller. An end for another DM or another ring id changes nothing. `onRingTimeout` ends the ring at the expiry and not before. Only an ended ring makes the caller leave the call.
   - The call button is a new `CallIcon`, a handset, in the DM header. Its label is "call", "join the call" (the friend is already in the call), or "open the call" (the user is in the call). The button is disabled while the ring rings. On the phone, if the user is in the call, the button opens the call view.
   - `startDMCall` joins the call first, so the caller waits in it. Then it sends `call_ring`. If the friend is already in the call, it only joins, and the server reports the ring as answered. If the join or the ring request fails, the ring state becomes `failed`.
   - Three effects in `App.tsx` handle the ring. At the expiry, the state becomes `no_answer` and the client sends `call_ring_cancel`. An ended ring makes the caller leave the call, and the notice clears after 4 s. If the caller leaves the call while it rings, the client sends `call_ring_cancel`.
   - The status strip shows "calling @bob…", "@bob answered", "@bob did not answer", "@bob declined the call", or "could not call @bob". It has a cancel button while the ring rings. The desktop call panel also shows for a DM while the user is in its call.
   - `web/src/voice/dm-call.test.ts` has six tests: the ring ack, the three ends, an end for another DM or ring, the timeout, `shouldLeaveCall`, and the status lines.
   - Known limits: a page reload during a DM call does not rejoin the call, because the rejoin hint covers voice rooms only. The friend gets the incoming-call card and the ring from slice 149-4.
5. 149-4 (built, client, callee side): the incoming-call card, the `ring` sound category, and the end of the ring on other devices. The code is in `web/src/voice/dm-call.ts`, `web/src/components/IncomingCallCard.tsx`, `web/src/components/App.tsx`, `web/src/notify/types.ts`, `web/src/notify/themes.ts`, and `web/src/theme.css`.
   - `web/src/voice/dm-call.ts` holds the ring state of the callee as pure functions. `onIncoming` ignores a push that is already expired, and a newer ring replaces the ring that shows. `onIncomingEnd` clears the ring for any `call_ring_end` of the shown DM, unless the push names another ring id. `onIncomingTimeout` clears the ring at the expiry and not before. `RING_REPEAT_MS` is 2500.
   - `IncomingCallCard` is a fixed card at the top centre. It shows the name of the caller and the text "is calling you". It has a decline button and an accept button. Its role is `alertdialog`.
   - The `ring` category is the first call category and is on by default. `CUE_FOR` maps it to the existing cue `04_someone_joins`, because the theme folders get no new file. The sound settings show it as "a friend calls you" and the user can turn it off.
   - An effect in `App.tsx` plays the ring at once and every `RING_REPEAT_MS` through `playCall`. The master switch, the `ring` toggle, and do-not-disturb silence it. It also needs an unlocked audio context. The same effect clears the card at the expiry.
   - A second effect clears the card if this device is in the call of that DM. The server leaves the joining connection out of the `answered` push, so the device that joined from its own call button would keep the card.
   - `TypeCallRingEnd` now also feeds the incoming state. A decline or an answer on another device of the callee dismisses the card here.
   - Accept opens the DM and joins the call unless the device is already in it. On the phone it opens the call view. Decline sends `call_decline`.
   - The `voice` notify event, the call started banner and sound, is no longer published for a DM, because the ring replaces it.
   - `.chalk-incoming-call` in `web/src/theme.css` sits before the "Phase 129: seasonal" section. The flair section and the seasonal section must each end with their own reduced-motion block, and `theme-flair.test.ts` and `theme-season.test.ts` enforce that. The pulse has its own reduced-motion block.
   - Tests are in `web/src/voice/dm-call.test.ts`, `web/src/notify/prefs.test.ts`, and `web/src/notify/gate.test.ts`.
   - Known limits: the ring plays in the app only, with no push for a closed tab. A page with no user gesture has locked audio, so the card shows and no ring plays. Do-not-disturb silences the ring.
6. 149-5 (built, client, desktop): the call view of a DM. The owner saw the call in a browser demo. A DM call looked like only a call bar, with no video. The slice shows the call in the DM, and a button switches between the call and the chat. The code is in `web/src/components/App.tsx`, `web/src/components/CallRail.tsx`, `web/src/components/VoiceCallPanel.tsx`, `web/src/components/icons.tsx`, and `web/src/theme.css`.
   - `dmStage` in `App.tsx` is the DM whose call view is open. `showDMStage` is true on desktop when the active channel is a DM, this device is in its call, and `dmStage` is that DM. While it is true, `<main>` gets `chalk-main--voice` and `chalk-main--dmcall`, and `VoiceCallPanel` mounts.
   - The CSS hides the message list and does not unmount it, so its scroll place stays. The composer gets the existing parked class, so it is hidden and not unmounted, and a draft survives.
   - `startDMCall` and `acceptIncoming` open the call view. `jumpToCall` selects the channel and, for a DM, opens its call view. The rail, the recording button in the header, and the Ctrl+Shift+V shortcut use it.
   - The header call button switches between the call view and the chat while this user is in the call. It shows the speech bubble (`ChatsIcon`, which now takes `size` and `fine`) while the call view shows. It shows the handset while the chat shows. The labels are "show the chat" and "open the call". The button has `aria-pressed` while the user is in the call on desktop, and the CSS gives it the accent colour.
   - `VoiceCallPanel` has no scratchpad caption in a DM, because a DM keeps its history. The bar shows "with @friend" after the duration. The media height measure of 133-12 has a DM branch. With no scratchpad feed, it grows the camera grid into the free space below the last child of the stage.
   - `CallRail` has the new prop `stageOnScreen`, default true. The mini tiles hide only while the page of the room shows and its stage shows. A DM that shows its chat shows the mini tiles of the friend.
   - In a DM call the rail shows the picture of the friend, or the initial, as a round 32px button under the timer. It goes back to the call. Its title is "call with @handle".
   - Rejected: a stage stacked above the chat. A DM chat is real history, and a stack leaves too little height for both. The owner chose a switch.
   - Rejected: the name of the friend as vertical text in the rail. The owner found it hard to read. The name is in the bar of the call view.
   - Known limits: the phone is unchanged. The phone already has the full call sheet, and the call button opens it. A page reload during a DM call does not rejoin the call.

## Later, not in the first version

- A notice of a missed or declined call in the DM. It must be a message that the client seals. The server cannot write into an end-to-end encrypted chat.
- Web push ringing when no chalk tab is open. It needs a call push kind and a short expiry.
- Native apps: iOS CallKit (see `PHASE-136-IOS.md`) and the native call engine of the Mac app.

## Manual checklist

Open. Use two browsers with two users who are friends. Alice calls Bob.

The caller's side (slice 149-3).

- Alice selects the call button. The strip shows "calling @bob…" and Alice is in the call.
- Bob accepts the card. Alice's strip shows "@bob answered" and then clears.
- Alice selects cancel while the ring rings. The strip clears and Alice leaves the call.
- Alice leaves the call from the call panel while the ring rings. The client sends `call_ring_cancel`.
- Nobody answers for 45 s. The strip shows "@bob did not answer", Alice leaves the call, and the strip clears after 4 s.
- Bob is already in the call. Alice's button reads "join the call", and Alice joins with no ring.
- Alice has two devices. A cancel on one device clears the ring on the other.
- On the phone, the call button opens the call view when Alice is in the call.

The callee's side (slice 149-4).

- Alice calls. Bob sees the card with the name of Alice, the text "is calling you", a decline button, and an accept button.
- The ring sound plays at once and repeats about every 2.5 s until Bob answers or declines.
- Bob turns off "a friend calls you" in the sound settings. The card shows and no ring plays. Do-not-disturb also silences the ring.
- Bob selects accept. The DM opens, Bob joins the call, and both hear each other. On the phone the call view opens.
- Bob selects decline. The card goes, and Alice sees "@bob declined the call".
- Alice cancels. The card on Bob's side goes.
- Bob does nothing for 45 s. The card goes at the expiry, and Alice sees "@bob did not answer".
- Bob has two devices. An accept or a decline on one device removes the card on the other.
- Bob joins the call from the call button of the DM on the device that shows the card. The card goes.
- Bob is already in a voice room. The card still shows, and accept leaves that room.
- Alice and Bob select the call button at the same time. Record what each side shows.
- A new tab has no user gesture yet. The card shows and no ring plays.
- The phone layout shows the card and the call view.

The checks of slice 149-5 (desktop).

- Alice starts a call. The DM shows the call view with the video in place of the chat.
- Alice selects the speech bubble in the header. The chat shows, and the rail shows the small video tiles of Bob.
- Alice selects the handset in the header. The call view shows again.
- Alice types a draft, opens the call view, and goes back to the chat. The draft is still there.
- Alice scrolls up in the chat, opens the call view, and goes back to the chat. The scroll place is the same.
- The call bar shows "with @bob" after the duration. The call view shows no scratchpad caption.
- The rail shows the picture of Bob, or his initial, under the timer. Selecting it opens the call view.
- Alice is in the call and selects the rail, the recording button in the header, or Ctrl+Shift+V from another channel. The DM opens on the call view.
- Bob accepts the card. The DM opens on the call view.
- The camera grid fills the free height of the call view. Resize the window and check it again.
- The phone layout is unchanged.
