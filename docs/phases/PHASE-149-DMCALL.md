# Phase 149 — a call between two friends

This phase lets a user call one friend from the direct message (DM) with that friend. This document is the plan and the slice record. Slices 149-1 to 149-3 are built. Slice 149-4 is not started.

**Status:** building: 149-1 to 149-3 built. Slice 149-0 is this plan. Slice 149-4 is not started.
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
   - Known limits: a page reload during a DM call does not rejoin the call, because the rejoin hint covers voice rooms only. The friend sees no incoming-call card and hears no ring until slice 149-4. Until then the friend joins from the call button in the DM header, which reads "join the call".
5. 149-4 (planned, client): the incoming-call card on desktop and on the phone, and the `ring` category with its cue mapping. The card handles accept, decline, and timeout. A second device dismisses its ring.

## Later, not in the first version

- A notice of a missed or declined call in the DM. It must be a message that the client seals. The server cannot write into an end-to-end encrypted chat.
- Web push ringing when no chalk tab is open. It needs a call push kind and a short expiry.
- Native apps: iOS CallKit (see `PHASE-136-IOS.md`) and the native call engine of the Mac app.

## Manual checklist

Open until slice 149-4 lands. Use two browsers with two users who are friends. Alice calls Bob.

The caller's side (slice 149-3). Bob has no incoming-call card yet, so Bob joins from the DM header.

- Alice selects the call button. The strip shows "calling @bob…" and Alice is in the call.
- Bob joins from the call button, which reads "join the call". Alice's strip shows "@bob answered" and then clears.
- Alice selects cancel while the ring rings. The strip clears and Alice leaves the call.
- Alice leaves the call from the call panel while the ring rings. The client sends `call_ring_cancel`.
- Nobody answers for 45 s. The strip shows "@bob did not answer", Alice leaves the call, and the strip clears after 4 s.
- Bob is already in the call. Alice's button reads "join the call", and Alice joins with no ring.
- Alice has two devices. A cancel on one device clears the ring on the other.
- On the phone, the call button opens the call view when Alice is in the call.

The callee's side and the ring (slice 149-4).

- Bob rings, and accept joins. Both hear each other.
- Bob declines. Alice sees "declined".
- Alice cancels. Bob stops ringing.
- Bob does not answer. The ring times out on both sides.
- Bob has two devices. An accept on one device stops the ring on the other.
- Bob is already in a voice room. The card still shows, and accept leaves that room.
- The phone layout shows the card and the call view.
