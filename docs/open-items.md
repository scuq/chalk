# Open items

What is **not** done. Shipped history lives in [phase-log.md](phase-log.md)
(engineering) and [../CHANGELOG.md](../CHANGELOG.md) (user-facing); this file
is the authority on what is still open, and `CLAUDE.md` points here rather than
carrying it.

Latest release: **v0.16.3** — keep this in step with the topmost `## vX.Y.Z`
heading in `CHANGELOG.md`. The `/release` skill updates it as part of cutting a
release. A stale pointer is worse than none, because it still reads as current.

Phase 164 is built, with slice 164-1. It ships in v0.16.3. The device checks are open. See "Phase 164" below.
Phase 159 is built, with all four slices. 159-4 ships in v0.16.0. The manual checks are open. See "Phase 159" below.
Phase 158 is built, with slice 158-1. The browser and app checks are open. Slice 158-2 is planned. See "Phase 158" below.
Phase 153 is in progress. Slices 153-1 to 153-5 are built. The device checks are open.
Phase 150 is built. The phone check is open.
Phase 149 is built, with all five slices. The browser checks are open.
Phase 143 is in progress. Slices 143-1, 143-2, 143-3, 143-4a, and 143-4b are built. The device run of 143-3 is recorded, and some device checks are open. The device check of 143-4a passed. The device check of 143-4b passed on 1 December 2026, with limits. The watch of the place at the bottom (test 2C) is open.
Phase 142 shipped in v0.13.1. Three checks on a phone are open.
Phase 141 is in progress. Slices 141-1 and 141-5 are built, and some device checks are open.
Phase 140 is built and shipped in v0.14.0, and 140-8 is deferred. Slices 140-1 and 140-2 are done. Slices 140-3a, 140-3b, 140-4, 140-5a, 140-5b, 140-5c, 140-5d, 140-6, 140-7, 140-9a, 140-9b, 140-9c, and 140-9d are built. Slice 140-9d shipped in v0.14.0: the native engine is in release builds, and it needs the new version of the app. The device checks of 140-1, 140-3a, 140-3b, 140-4, 140-5a, 140-5b, 140-6, 140-7, 140-9a, and 140-9b passed, except open checks of 140-4, 140-5a, 140-5b, 140-6, 140-7, and 140-9b. The device run of 140-9c passed. The first device run of 140-5c found a crash, which is fixed. The second run had no crash and found a black self-view, which is fixed. The device run of 140-5d closed the last check of 140-5c. In that run, the camera indicator of iOS stayed on after three very fast taps. The fix is built, and the device run passed all six indicator checks.
Phase 139 is in progress. Slices 139-1, 139-2, and 139-4 are built, and slice 139-3 is open. The manual steps of 139-4 are done (2026-12-26).
Phase 137 is the newest work. It is built, with all twelve slices, and the device checks are open.
Phase 135 is built. All ten slices are built. The device checks are open.
Phase 133 is built, with the voice room, and seven points of it are open.
Phase 131 has two small open points.
Phase 130 has two open points. The phase-doc index at the top of
[phase-log.md](phase-log.md) is the complete list of what exists and which
phases are *planned, not started*.

## Phase 164 — pushask: built, 164-1, with open device checks

Push is on by default in the iOS app. After sign-in the app asks for notification
permission, and a user who allows it gets direct-message pushes. Browsers and the
macOS app keep the opt-in of phase 65. 164-1 ships in v0.16.3. Record in
[phases/PHASE-164-PUSHASK.md](phases/PHASE-164-PUSHASK.md).

- The device checks are open. Run them on a real iPhone: the prompt after the
  first sign-in, a push after Allow, no second prompt after Don't Allow, the
  switch off and on, a server with push off, and the App Review instance.
- **Accepted property:** the opt-out flag belongs to the device, not to an
  account. A second account on the same device gets no automatic prompt. It can
  turn push on with the switch.

## Phase 159 — mictune: built, 159-1 to 159-4, with open checks

"when i speak" opens for a quiet microphone, auto tune places the marks, and
the room guard keeps the voice of a linked person out of the gate. 159-1 to
159-3 ship in v0.15.12. 159-4 ships in v0.16.0. Record in
[phases/PHASE-159-MICTUNE.md](phases/PHASE-159-MICTUNE.md).

- The manual checks are open: the gate in a call, auto tune, two machines in
  one room, a third person who talks far away, and a retest by the Windows user who reported the problem.
- A link is one-sided. Each person must link the other on their own machine.
- A person can be linked only from the settings dialog. The call panel has no
  link action on a tile.
- A user of v0.15.12 who turned the old checkbox on must link the person once.
  The old setting is dropped and not converted.
- The iOS native engine has no room guard. It could send a scaled gate through
  `sendGate`.
- The factor (3.16) and the look-ahead (120 ms) are constants, not tuned on real
  headsets.
- The first words of a neighbor can still leak when the signal latency is longer
  than the look-ahead. Firefox has no speaking state, so the guard has no effect
  there.
- The cause of the report (default marks too high) is inferred, not measured.

## Phase 158 — sessions: built, 158-1, with one gap

A browser in use stays signed in for up to one year from sign-in. Record in
[phases/PHASE-158-SESSIONS.md](phases/PHASE-158-SESSIONS.md).

- No screen lists the sessions of a user, and no button signs out every device.
  The only way to end a stolen session is to change the password, which revokes
  all other sessions. Slice 158-2 plans a session list with "sign out everywhere".
- A tab that talks only over the WebSocket does not refresh the cookie. A reload
  does, because the page calls `/api/auth/me` on every load.
- When a session expires in an open tab, the WebSocket closes with 1008
  "session expired". The client does not try to reconnect, and it does not show the
  login screen. This was already so before 158.
- Two checks are open: the cookie expiry in a real browser, and the cookie in the
  desktop and iOS app wrappers.

## Phase 153 — mediabox: IN PROGRESS, 153-1 to 153-5 built

Pictures, videos, and GIFs in the feed take their final size before the bytes
arrive, and a portrait video leaves no empty area under the player. Record in
[phases/PHASE-153-MEDIABOX.md](phases/PHASE-153-MEDIABOX.md).

- Slices 153-1 to 153-5 are built. A browser probe measured the boxes and
  the row heights.
- Slice 153-5: the `ResizeObserver` branch in `MessageList.tsx` for a reader in
  the middle of the feed no longer writes during a touch or a glide. It owes
  the growth and writes it once at rest, like the branch for a reader at the
  end. A Chromium probe with iPhone 14 emulation showed 0 writes under a held
  finger and a return within 2 px at rest. Chromium does not take back writes,
  so the gain on iOS is not measured.
- Open, device check of 153-5: images or a link preview that load above a
  reader with a still finger and during a fling, on a real iPhone and on
  Android.
- Watch, Android trade-off: on a browser that does not take back writes,
  growth above a held finger now stays visible until the finger lifts and the
  scroll rests. Before 153-5 the list corrected it at once. Rows without a
  reserved size, such as link previews and reactions, are the remaining
  sources.
- Open on a real iPhone: the checklist in the phase record. It includes a
  portrait `.mov` file, which has no poster and so no recorded dimensions.

## Phase 150 — scrollpad: built, phone check open

The chat in a voice room scrolls like every other chat. The server still
deletes it for everyone when the last person leaves. Record in
[phases/PHASE-150-SCROLLPAD.md](phases/PHASE-150-SCROLLPAD.md).

- Slice 150-1 is built. The owner checked it on desktop in a browser demo.
- Open on a real phone: the chat of a voice room. It must scroll, follow the
  bottom, and page older lines. The list is in the phase record.

## Phase 149 — dmcall: built, browser checks open

A call between two friends, inside their DM, with an in-app ring and no push.
Record in [phases/PHASE-149-DMCALL.md](phases/PHASE-149-DMCALL.md).

- Slice 149-1 is built. The store voice join accepts a DM and clamps it to two
  participants.
- Slice 149-2 is built. The server handles the ring frames and sends the
  ring pushes. It keeps no ring state.
- Slice 149-3 is built. A user can call a friend from the DM header and sees
  the state of the ring above the chat. A page reload during a DM call does
  not rejoin the call.
- Slice 149-4 is built. The friend gets an incoming-call card with accept and
  decline buttons, and a ring sound. The ring plays in the app only, with no
  push for a closed tab. A page with no user gesture has locked audio, so the
  card shows and no ring plays. Do-not-disturb silences the ring.
- Slice 149-5 is built. On desktop, a DM call shows the call view in place of
  the chat. A header button switches between the call and the chat, and the
  rail shows the picture of the friend. The phone is unchanged. A page reload
  during a DM call does not rejoin the call.
- The browser checks of both sides and of 149-5 are open. The list is in the
  phase record.

## Phase 148 — endroom: built, browser checks open

The owner of a temporary room can end it before its timer runs out. Record in
[phases/PHASE-148-ENDROOM.md](phases/PHASE-148-ENDROOM.md).

- Slices 148-1 to 148-4 are built. The handler and its fan-out have
  integration tests. Slice 148-4 adds the header add-member icon button and
  changes the invite guests button to a link icon. It also adds an end room icon button for the owner.
- Open in a browser: the owner ends a room while a guest and a second member
  are connected. The room must disappear for both members, and the guest must
  see the "room has ended" screen.
- Open in a browser: a member who is not the owner sees no end room button and no end icon in the header.
- Open in a browser: the end icon in the header opens the confirmation. Confirm ends the room. Cancel keeps it.
- Open on a phone layout: the members panel shows the end room button.
- Open on a phone layout: the add-member and guest-links buttons do not crowd the room name.
- Open in a browser: the header add-member button opens the friend picker, and
  "+ add a friend" opens the friends panel on its "add" tab.

## Phase 147 — phonenav: built, device checks open

A bottom bar on the phone list screen, no list head, and a conversation without
the global header. Record in
[phases/PHASE-147-PHONENAV.md](phases/PHASE-147-PHONENAV.md).

- Slices 147-1 to 147-3 are built. The checks ran in Chromium (iPhone 14
  emulation) only.
- Open on a real phone: the safe area on a phone with a home indicator, a phone
  with a notch (the chat bar below the status bar), a real network drop (the
  connection dot), landscape, a phone narrower than 360 px, and the four themes.
- Open on a real phone: a real call. The call bar must sit above the tab bar,
  and the voice tab must show the live dot.

## Phase 145 — sideways: built, the iPhone checks passed, other device checks open

A phone on its side keeps the phone layout and its place. The headers hide while
the keyboard is open. Record in
[phases/PHASE-145-SIDEWAYS.md](phases/PHASE-145-SIDEWAYS.md).

- Slice 145-1 is built. The checks ran on the iPhone 17 simulator and in
  Chromium emulation only. The device checklist is in the phase doc.
- The owner passed the iPhone checks on an iPhone 17 Pro on 30 November 2026:
  turn and type, the call view, the web call sheet, the lightbox, the thread
  panel, and the emoji picker on its side.
- Not run: a real Android phone, the Safari PWA, the iPad simulator, and the
  admin view on a phone on its side.
- Known limit: with the keyboard open, about one message row is visible. The
  row is slightly clipped at the top.

## Phase 143 — iosplace: IN PROGRESS, 143-1 to 143-3, 143-4a, and 143-4b built

The iOS app reloads a stopped page under a rule, the phone reopens the chat and
the row where the reader was, and the scroll of the feed is measured. Record in
[phases/PHASE-143-IOSPLACE.md](phases/PHASE-143-IOSPLACE.md).

- Slices 143-1, 143-2, 143-3, 143-4a, and 143-4b are built. The checks ran on the iPhone 17
  simulator, and the device run of 143-3 on 30 November 2026 (iPhone 17 Pro).
  The owner also passed the device checks for a call in the background and for
  forgetting the place. On the same day the owner passed the device check of
  143-4a on the phone against the test server: flings at the bottom of a group
  of 400 messages, three reopenings with pictures that load, a slow scroll up,
  new messages while the reader is a screen above the end and under a finger
  held still, and three reopenings at the bottom. Other device checks are open. The list is in the phase
  doc.
- Slice 143-2 also fixes a tap on a notification that reaches the app while the
  page loads. The measurement used a page that reloaded after a crash. A real tap
  and a real cold start did not run.
- The owner passed these device checks on 30 November 2026: a place after the
  end of the app and a reopen mid-feed, in a group and in a 1:1 chat, and a
  forced stop of the page in the foreground.
- Not run on a device: a stop of the page in the background, and a place in an
  open chat on an iPad. Ten minutes of heavy use in the background did not make
  iOS end the page.
- Open, intermittent, and not blocking the phase: the place at the bottom (test
  2C). Once, after the end of the app and a reopen in a group of 400 messages,
  the feed was near message 373 and not at 400. A second try showed a saved
  place with `atBottom` true, and the fault did not come back. The owner reports
  similar behavior now and then on the released version, which has no place, so
  an older cause is possible. The simulator did not reproduce it in 7 reopenings,
  at four connection speeds, with 3 scrolls by finger to the bottom. Slice
  143-4a reproduces a mechanism on iOS that leaves the feed above the bottom
  (see the next point). That it causes 2C is likely and not proven. The device
  check over a few days settles it. The owner passed three reopenings at the
  bottom on 30 November 2026. Three passes do not prove the cause, so the point
  stays open and the owner watches it for some days.
- Fixed in 143-4a (device check passed): in Chromium (iPhone 14 emulation),
  a row grows by 350 px when the reader is at the bottom, a touch already
  released the landing anchor, and one scroll event of 1 px falls before the
  `ResizeObserver` of the same frame. In 6 of 6 runs the feed ended 347 px above
  the bottom, stopped following, and saved the place with `atBottom` false. A
  growth of 60 px (below `PINNED_THRESHOLD_PX`) gave 0 of 6. Without the scroll
  event, 0 of 12. The scroll was synthetic. The scroll listener in
  `MessageList.tsx` sets `pinnedRef` from the distance to the bottom and cannot
  tell a scroll of the reader from growth. Slice 143-4a ends the follow only
  when the reader moves up. On the iPhone 17 simulator, rows that grew during
  five flings left the old build stuck in 5 of 8 runs, and the new build in 0 of
  8. If this is the cause of test 2C: likely, not proven.
- Not run: a real push tap. The test server has no APNs key.
- Open point of 143-1: `MacWebView` of the Mac app has the same unlimited reload.
  The plan does not name it, so it is not changed. The rule for the Mac app
  comes later.
- Open points of 143-3: images that load above a reader with a still finger, a
  new message at the bottom, and the keyboard did not run on the device. In the
  simulator, no write happened for the images.
- Slice 143-4b is built and checked on the iPhone 17 simulator. The owner passed
  the device check on 1 December 2026 (iPhone 17 Pro, Debug build, test server
  through a tunnel, group of 400 messages). Older pages are requested two screens early. A page that arrives during
  a touch or a glide waits until the scroll rests, and the row under the top
  edge is put back. WebKit took back a scroll write during a touch or a glide
  (on the iPhone 17 Pro, 4 of 5 prepend writes within 13 ms to 50 ms). In the
  simulator, the old build skipped 84 to 282 messages in a fast flick, and the
  new build skipped 0 in 8 flick runs. The cost is that a fast flick stops at
  the top of the loaded messages until the scroll rests. The owner says that
  this stop is acceptable. In the valid recording, three pages joined at rest and
  none in a touch or a glide, and 8 writes were not taken back. In 143-3, 4 of 5
  joins were taken back. The first fast-flick try stopped near message 203 and
  was not recorded, and the cause is undecided. The check did not run on a 120 Hz
  screen (the recorder sampled about 60 frames per second), on an iPad, in
  Safari, for pages of the thread panel, or for pictures that load under a held
  finger. A real network was used only through the tunnel. The checks are in the
  phase doc.
- Open point of 143-4a: the keep correction (a held row in mid-feed) is
  unchanged in 143, because no measurement showed what is right when pictures
  load above a held finger. With a finger held still, growth does not follow
  until the finger lifts. Slice 153-5 now holds the write until the scroll
  rests. The device check of 153-5 is open. `ScrollProbe` stays until 2C is
  settled.
- `reentry-landing` failed in setup by a click timeout in some runs, on HEAD and
  on the 143 builds. The cause is unknown.

## Phase 142 — pins: SHIPPED in v0.13.1, phone checks open

A fix for a device id and an identity that changed their owner, and for channel
keys that went to a replaced identity. Record in
[phases/PHASE-142-PINS.md](phases/PHASE-142-PINS.md).

- Slices 142-1 to 142-5 shipped in v0.13.1, with the slices of phase 140
  that were built at that time (140-1 to 140-3b). This line is a record of
  that release, not the state today. For the state today, see the phase 140
  section.
- Slice 142-6 shipped in v0.14.0. A pin that cannot be read is not a
  first contact: the client ends the dial before the hello and dials again.
  A quick check on an iPhone on 29 November 2026 showed no warning about the
  server in normal use.
  A browser whose storage is blocked for good cannot connect. The owner
  accepted this on 29 November 2026.
- Slice 142-4 closed D4: the voice fingerprint check of both engines reads the
  key through the pin store for a member. A guest has no pins and trusts the
  first key of each person in the session. This is a limit.
- The integration job of CI runs only by hand and does not create the schema or
  the fixtures. 12 of the 13 skipped integration tests need running servers
  (`CHALK_TEST_HTTP_1` and `CHALK_TEST_HTTP_2`), and the other needs `pg_dump`.
  `connUser` has 33 uses, and two are tested directly. A test of the source
  (`caller_guard_test.go`) covers the rest: it fails if a function outside a
  short list takes the caller from the device. It does not run the handlers.
- Run in two desktop browsers on the present code (`identity-pins.mjs`, 51 of
  51 checks): the key-changed warning, the identity wall, the confirm button
  in the members panel, and the page reload with a new device id. The same test
  fails on the code before phase 142, so D1 (upload path and authorship of
  stored messages) and D3 (the silent notice) are shown, not only read.
- Run on 29 November 2026 on an iPhone in the iOS app (Debug build, native
  call engine) against the fixed server: sign-in after a close and reopen,
  the author of messages, messages both ways, a picture upload, a profile
  picture, and a voice call. All passed.
- Run in a browser: ann refuses the voice call of a replaced identity, and with
  the right pin the same call connects. On the code before 142-4 the same test
  gives 50 of 51, and the call connected.
- Not run, and open: two accounts in one app on the phone, the key-changed
  warning and the confirm button on the phone, and one call on the native
  engine in the iOS app after 142-4. The list is in the phase doc.
- No flow replaces an identity. The server refuses every replacement
  (`identity_exists`). The flow must ask for the password and a TOTP code, and
  the peers must confirm the key. It is a later phase.
- The client protects the members that it already pinned. At first sight, it
  trusts what the server returns.
- An older server refuses a rotation that names omitted members, so the
  rotation fails there.
- If another account already took a device row, the row stays with that
  account, and the real owner gets a new device id.
- No flow exists for a user who lost the encryption phrase.
- Unknown: if anyone used the defects. The server did not log a device move.
  The phase doc has a read-only query for wraps from a signer without a stored
  identity. It found none on the development database.

## Phase 141 — servers: IN PROGRESS, 141-1 and 141-5 built

Several servers for each user in the native shells. One server is active, and
the others are muted. Record in
[phases/PHASE-141-SERVERS.md](phases/PHASE-141-SERVERS.md).

- Slice 141-1 is built: the iOS server list, the list on the server screen, the
  **switch server** item in the user menu, and the `chalkShell` bridge. The
  iOS Settings toggle is gone. The simulator build and 41 Swift tests passed
  on the Mac, and the web suite passed.
- The 141-1 device checks are open: the server screen with a list, the menu
  item in the app, the switch, and the migration of the single server of 136-2.
  The list is in the phase doc.
- Unknown: what a running call does when the user selects **switch server**.
  The switch removes the web view.
- Until 141-2 ships, a switch does not mute the old server.
- A server with an older chalk has no **switch server** item and no link. An
  app with only that server has no way back to the server screen, except a load
  failure. A Home Screen quick action is a candidate. It is not decided.
- Slice 141-5 is built (approved on 1 December 2026): the iOS app checks that
  an address is a chalk server before it saves it, and checks a server each
  time its page opens. The simulator run and 119 Swift tests passed. Not run:
  the typed address by hand, a device, the Mac app, a real 503 maintenance
  page, a redirect at page load alone, and a call that is open when the page is
  refused. A sign-in proxy that redirects to another host no longer works with
  the apps. Electron has no probe. Not decided.
- Slices 141-2 (iOS mute), 141-3 (macOS mute), and 141-4
  (Electron mute) are not started. Slice 141-3 keeps only mute on macOS. The
  server list exists on macOS through the shared code, and slice 138-2a added the
  `chalkShell` handler, and it works in the running app.

## Phase 140 — native call engine for iOS: BUILT, SHIPPED IN v0.14.0, 140-8 deferred

The call of the iOS app moves from the web view into Swift. Record in
[phases/PHASE-140-NATIVECALL.md](phases/PHASE-140-NATIVECALL.md).

The server part of phase 140 ships with v0.14.0. The iOS app build 0.14.0 (1) was archived and validated on 29 November 2026, with one warning: there is no dSYM for WebRTC.framework, and the warning does not block the upload. The upload and the checks of a Release build on a device are open.

- Slice 140-1 is done. The gate is decided: it passed on a device on
  18 November 2026, in the background and with the screen locked. The page
  WebSocket stayed open, and the page answered every ping. The phase continues
  with slice 140-2.
- Two design rules follow, and the phase doc records them. During a call,
  Swift wakes the page at least every 1 s to 2 s. Call sounds and notification
  sounds play in Swift.
- The header search is done. `RTCAudioCustomProcessingDelegate` is absent and
  `RTCAudioDevice` is present. Slice 140-4 chose WebRTC statistics for the
  level and not captured samples.
- Open: each gate run lasted about 3.5 min, not 5 min. A longer run, for
  example 30 min, is not measured.
- The package `stasel/WebRTC` links into release builds. Since slice 140-9d the
  native engine is on in release builds too.
- Slice 140-2 is built: the negotiation code moved from `call.ts` into
  `negotiation.ts`, and `engine.ts` names the call surface. Browser check
  done, no device needed. The peer map, the glare fallback, and the signal
  dispatch stay in `call.ts`.
- Slice 140-3a is built. An audio call runs in Swift behind the `chalkCall`
  bridge, in Debug builds only. The device checks passed on 18 November 2026:
  audio in both directions, no stutter in the background, talking with the
  screen locked, and the microphone indicator goes off after hang-up. A
  speaker button switches between the loudspeaker and the earpiece.
- Decided: `NativeVoiceCall` keeps its own copy of the peer map and the signal
  dispatch. The dispatch of `call.ts` is interwoven with media and screen
  share, and a copy keeps the slice small.
- `docs/threat-model.md` names the call bridge and the data on it.
- Slice 140-3b is built: volume and mute for each person, and call sounds that
  play in the app, in Debug builds only. A sound must be https with the server
  origin, and the download refuses redirects. The device run passed on
  29 November 2026. The record is in the phase doc.
- A call through the TURN relay is not tested, because the relay was not
  reachable from the test network. The fix for the order of local ICE
  candidates passed on a device (the phone sent the offer, and it rejoined two
  times), but not where only a relay path exists. The log order of candidate
  and offer was not checked on the device.
- The keep-alive connection pair fixed a rejoin defect in the background. The
  cause is probable, not proven, because the audio log lines were not recorded.
  The microphone indicator stays on while the user is alone in a room.
- The voice fingerprint check in `call.ts` and `native-call.ts` reads the
  identity with `fetchIdentity` and not through the pin store. A test shows
  this for the native engine. The web engine is read in the code and not run.
  Slice 142-4 fixed it for both engines, in v0.13.1.
- The package links into release builds. Slice 140-9d put a list of licenses in
  the app. Nobody with legal training checked the list. Its texts come from the
  current sources of the projects, not from the versions in the binary. The
  export record of phase 136 holds a decision of the owner of 25 December 2026:
  the decision of 16 November 2026 also covers BoringSSL inside WebRTC in
  release builds. The question of the annual self-classification report stays
  open.
- Slice 140-5a is built: a native SwiftUI call screen replaces the phone call
  view of the page, in Debug builds only. It shows no video in this slice. Simulator
  tests passed on the iPhone and the iPad, with the sound on. The device run passed on 29 November
  2026 on an iPhone 17 Pro, with a Debug build, against the development server
  and a desktop Chrome as the second person. All 14 steps passed, and the run
  was also a native call on a server with 142-4. Four checks are open: a real
  avatar picture (no result was reported), a physical iPad, the error text on
  the native screen, and a call through the TURN relay. The real video check
  is closed by the device run of 140-5b. The record is in the phase doc.
- Slice 140-5b is built: a native call receives the cameras and the screen
  shares of other people, and the native call screen shows them, in Debug
  builds only. Simulator runs with sound passed, against a browser bot. The
  device run passed on 29 November 2026 on an iPhone 17 Pro, with a Debug build,
  against the development server and a desktop Chrome. It covered the camera,
  the share with sound, the volume of the shared sound, the large view,
  rotation, the background, and the locked screen. These device checks are
  closed: a desktop browser camera and share, smoothness and heat, lock and
  background with video, and program audio with its volume. Six checks are
  open: a physical iPad, an avatar picture, the relay (the owner tests it on
  the production server), more than one other person, senders in Firefox or
  Safari, and this app with an older server page. The record is in the phase doc.
- Candidate, not fixed: the camera copy of a sender is not smooth while that
  sender shares a screen. In the 140-5b device run, the camera picture of a
  desktop Chrome was not smooth during a share with a playing video, and was
  smooth after the share. The probable cause is from the code and is not
  measured. While a share runs, `divideBudget` in `web/src/voice/adaptive.ts`
  limits the camera copy to `CAMERA_THUMB_BPS` (250 kbit/s). `applyBudget` in
  `call.ts` sets no resolution limit and no frame-rate limit for a camera copy.
  So the full picture size at that rate probably loses frames. This concerns
  every receiver. The load of the sending CPU is not excluded. Fix idea: scale
  the camera copy down while a share runs.
- Slice 140-5c is built: a native call sends the own camera, with a flip
  between the front and the back camera and a bit rate budget, in Debug builds
  only. Simulator runs passed against a browser bot. The device run of 29
  November 2026 (iPhone 17 Pro, Debug build) passed the camera, the orientation,
  the flip, the mirror, both cameras, off and on, background, lock, and 5 min
  with both cameras (smooth, the phone was not warm). A declined phone call
  crashed the app. The H.264 encoder of WebRTC copies an I420 picture without a
  check of the size, and the black picture was I420. The fix sends black
  pictures as pixel buffers. Rule for slice 140-7 and a later slice 140-8: never give an
  I420 buffer to a video source that is sent. The second device run of 29
  November 2026 had no crash. It passed ten quick camera toggles on the remote
  side, a flip while the camera toggles, background and lock three times, a
  declined phone call, an answered one, unmute and camera after it, rejoin with
  the camera on, and the dots after camera off and after leave. After some
  toggles the own small view stayed black until the phone turned or the camera
  flipped. The fix makes the engine report each video change, so the call
  screen looks again. The device run of 140-5d closed this check: the own
  picture was there after 10 camera toggles at different speeds. The diagnostics drawer for a native call moves
  to 140-9. The record is in the phase doc.
- Slice 140-5d is built: a new tile grid for the native call screen, in Debug
  builds only. The app owns the geometry. With two people, the other person
  fills the stage and the own camera floats and can be dragged to a corner.
  With three or more people, the grid has the largest tiles, and no tile of
  an upright area is wider than tall. A page holds at most 12 tiles, and the
  user swipes between pages. A screen share is large until the user chooses
  everybody. The 76 Swift tests passed on the iPhone and the iPad simulator.
  Simulator runs passed: five people (four browser bots, three
  cameras, two shares) and a one-to-one run. Debug and Release device builds
  succeed. The owner ran it on the phone on 29 November 2026. The one-to-one
  layout, the drag of the own camera, a share, the double tap, rotation, and
  the person sheet passed. A third account did not run, and the owner accepts
  this without a test. One step failed: after three very fast taps on the
  camera button, starting from on, the picture was gone but the green camera
  indicator of iOS stayed on, and the camera hardware still ran. This matters
  for privacy and happens in Debug builds only. Two faults were found by
  reading the code. The page sent two camera opens, and the app kept one
  camera object and never closed the other. Also, the on and off orders could
  overlap, and nothing checked that the hardware stopped. It is not proven
  which fault caused the failure. The fix is built and checked on the phone: the page opens one time,
  the app stores the camera before it opens, the orders run one after the
  other and the newest order wins, and the close checks that the capture session
  stopped. The tests are 2121 web tests and 76 Swift tests. The owner
  tested the fix on the phone on 29 November 2026, and all six checks passed:
  a double tap at the first opening leaves the camera on, and the green
  indicator goes out after camera off, after three very fast taps (also five
  times at different speeds), after two fast flips and then off, and after
  leaving the call with the camera on. Not run: the pages, and a share with three or more
  people. Not tested: more than five real people (the server limit is 5) and
  the speaker move with real audio. The record is in the phase doc.
- Slice 140-6 is built, in Debug builds only: a PiP window for the native call.
  It opens by itself when the app leaves the screen while the video of another
  person arrives, and the pip button opens it by hand. The app chooses the
  video: the large tile, then a screen share, then the person who speaks.
  The own camera pauses outside the app, because it needs the `voip`
  background mode or an Apple entitlement. The owner can revisit this. The
  live run found "call setup with a peer failed: transaction aborted". The
  key lookup of the fingerprint check now runs up to 5 times if it throws.
  A missing identity is not tried again, and the check stays fail-closed. The
  tests are 2124 web tests and 79 Swift tests. The run passed on an iPad
  simulator. The device run of 29 November 2026 passed all eleven checks on an
  iPhone, with a desktop browser as the other side. Open, not tested by the
  owner: a rotated phone camera of another person, heat and battery over a
  long PiP, a speaker change with real voices, a physical iPad, and other
  browsers as the other side. Hardware H.264 decoding is not confirmed,
  because the run did not record the codec. The record is in the phase doc.
- Slice 140-4 is built, in Debug builds only: the transmit gate of a native
  call, with all four modes. Decision of the owner, 29 November 2026: the gate
  uses the statistics of WebRTC and not an own audio device, and push to talk
  and push to mute get a hold button on the call screen. In the simulator, the
  audio level keeps updating while the track is off, and the input gain cannot
  be set. So the settings hide the gain slider, echo cancellation, noise
  suppression, and automatic gain control in the app. The gate runs in Swift
  and looks every 50 ms, so the start of a word can be cut. A missing level
  counts as silence, and mute wins over the gate. An older app without the
  gate always transmits. The tests are 2130 web tests and 89 Swift tests. A
  live run in an iPhone simulator passed. The device run on an iPhone passed
  all eleven checks on 29 November 2026: the level estimate fits the voice of
  the owner, the cut at word starts is acceptable, the hold button works with
  real fingers and with a system gesture, and the meter in the settings moves
  during a call. So the statistics gate stays, and the own audio device is
  not necessary. Open on a device: an iPad, VoiceOver, and another phone
  model or a headset microphone. The factor 2 is tested with one voice and
  one phone, and the behavior with a headset is unknown. The record and a parity check are in the phase doc.
- The parity check before slice 140-9 (a reading of the code) found these
  differences from the web engine, and slice 140-7 closed the gap background blur: the choice of the
  microphone and of other camera devices, a live change of the relay-only
  setting, the iPad pop-outs, parked media after a dropped WebSocket, and the
  full diagnostics drawer, which slice 140-9c closed. Slice 140-9a closed two points: if the bridge
  versions of page and app differ, the call now runs in the page, and the
  native screen covers the web call panel on the iPad.
- Slice 140-7 is built: background blur for the own camera of a native call, with Vision person segmentation and Core Image, at the strength of the web client. It passed a live run in an iPhone simulator, 96 Swift tests, and 2133 web tests. Its device run on an iPhone passed all eleven checks on 29 November 2026. The call report of 29 November 2026 closed the check for the mask: the phone used the better mask, at 22 ms for each picture. Open on a device: an older phone, PiP and blur together, and an iPad. The record is in the phase doc.
- Slice 140-9a is built: the fallback to web calls and the iPad check. It passed a live run in an iPhone simulator, 96 Swift tests, and 2138 web tests. A quick device check on an iPhone on 29 November 2026 passed: a native call as before, a native call after a cold start, and no input volume in the settings outside a call.
- Slice 140-9b is built: a call survives a dropped connection and a reload or a crash of the page. The app keeps silent audio for 30 s, because iOS does not let an app in the background open the microphone again. It passed live runs in an iPhone simulator, 96 Swift tests, and 2159 web tests. The rule that stops a crash loop did not run live after its last change. Its device run on an iPhone passed all seven checks on 29 November 2026: flight mode with the app open, in the background for 10 s, and in the background for 1 min, a change from Wi-Fi to mobile data, mute, camera, and a leave. The owner also checked, quickly, that Chrome joins again after a reload and that a call does not rejoin after a logout and a login. Open on a device: a phone call in the 30 s, memory pressure, and the rule that stops a crash loop, live. Not recorded: if the change to mobile data used a relay. The record is in the phase doc.
- Slice 140-9c is built: the report and the debug view of a native call now show the codec and the size of each stream, and the settings have a button to copy the call report, also on a phone. It passed a live run in an iPhone simulator with camera and blur, 96 Swift tests, and 2169 web tests. Its device run on an iPhone on 29 November 2026, on Wi-Fi, passed: H.264 both ways with VideoToolbox, the own camera at 720x1280 and 30 frames each second, the blur at 22 ms for each picture with the better mask, and a direct path of 9 ms. The copy button works. This closed the open checks on hardware decoding (140-6) and on the mask (140-7). Open: a report over mobile data and over a relay. The record is in the phase doc.
- Slice 140-9d (the switch) shipped in v0.14.0. The two message handlers are in release builds. Only the probe of 140-1 and the log lines stay in DEBUG. The call handler has a new name, `chalkCalls`. The page of v0.13.1 knows `chalkCall` and would make a call with audio only and without a fallback. With the new name an old page makes web calls. The app has a list of licenses, which a link on the server selection screen shows. It passed 98 Swift tests on both simulators, 2169 web tests, and Debug and Release device builds. A Release build in an iPhone simulator passed ten camera toggles, a network cut of 8 s in the background (the call joined again and sound arrived), and the license screen. A Release build against a server built from v0.13.1 made a web call with video in the web call screen. Open: a Release build on a phone and on a physical iPad, a call through a relay, and an upload to TestFlight. The record is in the phase doc.

## Phase 139 — review instance: IN PROGRESS, 139-1, 139-2, and 139-4 built

A second chalk instance that the Apple reviewer signs in to. Its password login
has no TOTP step. Record in [phases/PHASE-139-REVIEW.md](phases/PHASE-139-REVIEW.md).

- Slice 139-1 is built and committed: review mode in chalkd. It needs two
  gates, the `CHALK_REVIEW_MODE` env var and the row of the table
  `review_instance`. If the env var is set and the row is missing, chalkd does
  not start.
- Slice 139-2 is built (2026-11-16): `chalkctl review` (init, up,
  down, status, registration, and remove), the second site block in the
  Caddyfile, and the repin in `chalkctl update`. Only the `--no-start` paths
  run in tests. The `systemctl` and `podman` steps are not verified on a real
  host.
- Slice 139-3 is open: `review snapshot` and `review reset`.
- Slice 139-4 is built (2026-12-25): the text of the review
  notes is in `docs/app-store.md`. The phase-log row is still to add. The
  changelog entry exists since 139-2. The manual steps are done
  (2026-12-26): the owner says the review instance is ready, and the review
  information (sign-in) went in with the TestFlight submission. The credentials
  are not in the repository. Open: the notes for the App Review submission.
- Slice 139-3 is not started.

## Phase 137 — phone polish: built, the device checks are open

All twelve slices are built, record in [phases/PHASE-137-POLISH.md](phases/PHASE-137-POLISH.md).
On the phone, the composer is one outlined box. The field is full width and
grows with the draft. The tools and send are in a row below it. Consecutive messages
from one person group on the phone. The conversation rows are taller, an unread name
is bold, and the unread dot sits under the time. The friends, voice, and hidden rows have a chevron
that turns, and an open section fades in. The headers stay on one row, and a long name is cut.
The parking lot mark is small. The chat and the list slide in for a short time, and a swipe back does not slide a second time.
Friend chips fill the top of the list in up to two lines, with a count button at the right.
The filter button opens a filter bar with a name field and kind chips, and the list then shows only conversations.
The Parking Lot and the threads are icon buttons in the list head, with filter, add a friend, and new channel.
A direct conversation shows the name with no "@", and the presence dot marks it.

- **The 137-1 device checks are open.** The live probe used an iPhone 14
  emulation. Not tested on a device: the composer above the keyboard on an
  iPhone and on Android, no jump when the field gets focus, a grown field with
  the keyboard open, and the emoji picker position above the composer.
- **The 137-2 device checks are open.** Not tested on a device: a long press
  on a follow-up row shows its time, grouping with timestamps turned off in
  settings, and the head row of a thread reply.
- **The 137-3 device checks are open.** Not tested on a device: the pressed
  shade shows and clears on a tap, a voice room row with people and an unread
  dot, and the last row of the hidden shelf.
- **The 137-4 device checks are open.** Not tested on a device: the voice row
  with a live room and an unread dot, the hidden row with its count and dot,
  and the fade-in, which must be instant with reduced motion turned on. The
  voice row was not seen in the emulation, because voice rooms are off on the
  dev stack.
- **The 137-5 device checks are open.** Not tested on a device: a long display
  name in the header, the account menu opening and fitting, a voice room header
  with the "call" button, and a direct message header with the "dm" tag.
- **The 137-6 device checks are open.** Not tested on a device: the parking
  lot mark at 96 px after you park and unpark, and the mark in a light theme.
- **The 137-7 device checks are open.** Not tested on a device: the slide on a
  row tap and on the back button, no second slide after a swipe back, no slide
  with reduced motion turned on, and a notification tap that opens a chat. The
  emulation did not check reduced motion.
- **The 137-8 device checks are open.** Not tested on a device: the dot of an
  away friend, a long friend name, the chips measuring again after the phone
  rotates, and a chip tap for a friend with no chat yet. The emulation could not
  stage an away friend. It did not test more than 24 friends or a waving name.
  137-11 changed the layout of the chips, and its own checks cover the cut of a long name.
- **The 137-9 device checks are open.** Not tested on a device: the chip row
  scrolling sideways, a hit in the hidden shelf that opens it, a channel found
  by its full name while short names show, and a live voice room under the
  voice chip. The emulation had no voice room, no hidden hit, and no short name.
- **The 137-10 device checks are open.** Not tested on a device: the five head
  icons are easy to tell apart, the dot on the threads button with an unread
  reply, the head on the narrowest phone, and a renamed parking lot that is
  still found. The emulation did not show the unread dot or the head with no
  parking lot (four buttons).
- **The 137-11 device checks are open.** Not tested on a device: full names with
  eight friends or fewer, a count button that is easy to hit, a proportional
  font with no third line of chips, and the chips after the phone rotates. The
  emulation had nine friends and no away friend.
- **The 137-12 device checks are open.** Not tested on a device: a DM row shows
  the presence dot and no "@", and the dot changes when the friend goes away or
  offline.
- **Deferred: the swipe settle ignores reduced motion.** The settle uses a
  hard-coded 160 ms (`theme.css` and `SWIPE_SETTLE_MS` in `use-swipe-back.ts`).
  Reduced motion does not turn it off.

## Phase 135 — phone: built, the device checks are open

135-1 to 135-10, record in [phases/PHASE-135-PHONE.md](phases/PHASE-135-PHONE.md).
The chat list is the only phone layout. The menu button, the slide-in channel
list, the Zuckermode setting, and the `roster.viewMode` preference are gone. The
phone does not mount the sidebar (135-2). `VoiceSinks`, the audio of a call,
mounts once at the top of the app, outside every layout branch. On the phone,
each layer (chat, thread, panel) is a history entry, so the system back closes
it (135-3). The viewport meta asks Chromium to shrink the layout for the keyboard, the
phone document does not scroll, and phone tap targets are 44 px (135-4).
In a call, the phone has a call bar above the composer on every screen except
the call view. A tap on it opens the call view, a full-screen layer with
a history entry of its own (135-5). `ZuckerCallBar` and the footer voice controls
are gone.
On the phone, a call keeps the screen on and shows on the lock screen with
microphone, camera, and hang up where the phone supports them. A flip button
switches between the front and the back camera (135-7). The owner chose to
build 135-7 before 135-6. When the page shows again, the client reconnects at
once or checks the open socket with a ping, and an answer with the same ref
proves it (135-6). A long press or a right-click on a list row opens a sheet
with notifications, hide, group, and, for the owner, rename (135-8). The sheet
is a history layer, and the sidebar and the sheet call the same handlers.

- **Three things are not on the phone.** The order within a group has no
  effect on the phone list, which sorts by newest activity. The channel header
  image has a desktop dialog as its editor. The nick colour of a friend is in
  the friend-row menu of the sidebar.
- **The 156 device checks are open.** The live probe used an iPhone 14 and a
  Pixel 7 emulation with touch holds sent through CDP. The iOS Simulator now
  covers the callout and the lift click (156-3) for the message sheet and
  the row sheet. It does not cover the reactors sheet or the call sheet.
  Not tested on a real
  iPhone (Safari) or a real Android phone (Chrome): a long press near the
  bottom opens the sheet, no accidental delete, a tap right after it opens
  does nothing, a hold on a reaction opens the reactors sheet, iOS shows no
  text callout, Android shows no second menu, a hold of about 1 s leaves the
  sheet open, and a field in the row sheet takes typed text.
- **The 135-8 device checks are open.** The live probe used a mouse long press
  with emulation. Not tested on a device: a finger long press on iOS and on
  Android. The iOS Simulator covers the text-selection callout on the row
  sheet (156-3). A real iPhone is still open.
- **A tab that did not reload can still show the old drawer.** The update
  banner reloads it.
- **The spec `test/e2e/mobile.spec.ts` is not executed.** Its header says why.
  Only `driver.mjs` ran after 135-1. The other five changed probes were
  checked for syntax only.
- **The 135-3 device checks are open.** A real Android back button, Android
  predictive back, and the iOS edge swipe in an installed app are not tested.
  Chrome can skip history entries that a page adds without a user gesture.
  Every push in 135-3 follows a tap.
- **The 135-4 device checks are open.** The keyboard on Android Chrome and
  Brave with the new meta (a double resize is possible), the iOS keyboard
  close, and pull-to-refresh on Android Chrome and in an installed iOS app are
  not tested.
- **Panels not measured for 44 px.** The probe measured the list, a chat, the
  composer, and one dialog. The settings panel, the friends panel, and other
  panels are not measured.
- **The 135-5 device checks are open.** The drag-down close and the double tap
  on a video are pointer gestures, and the live probe did not drive them. Real
  devices and screen share on an Android phone are not tested. Eight audio
  cards without a scroll were not seen (the probe had four).
- **The 135-7 device checks are open.** The probe did not observe the wake
  lock, and only unit tests cover it. Not tested on a device: that the screen
  stays on, the lock-screen buttons on Android and iOS, a flip without a black
  frame or a failure, and the wake lock in an installed iOS 18.4 app. Interrupted
  calls, audio route changes, and recovery after a microphone permission change
  are also open.
- **The 135-6 device checks are open.** The live probe used emulation and a
  switch that drops frames. Not tested on a device: a real iPhone or Android
  phone that returns from the background, an installed iOS app with WebKit bug
  308073, and a laptop that wakes from sleep.
- **The 135-10 device check is open.** Not tested on a real iPhone, in Safari
  and in the iOS shell: that the keyboard does not cover the fields of sign-up
  and login, and that a tap on the next field scrolls it into view. The probe
  used Chromium with an iPhone 13 profile.
- **The 135-9 device checks are open.** Not tested on a device: an installed
  iOS app that returns from the background keeps the microphone and camera
  without a prompt (5 s and 60 s), the camera returns without a prompt, the
  microphone indicator goes off 30 s after a drop that does not recover, and a
  desktop rejoin keeps the same microphone. Unknown: how often iOS stops the
  capture tracks in the background.
- **135-6 has three plan items not built.** There is no HTTP catch-up fallback
  and no forced reload for a stuck iOS socket beyond the 5 s connect timeout.
  There is no detection of a frozen page by timer drift. There is no new header
  element, because the header status already shows the connection state.
- **The `--phone` voice shots of `ui-sweep.mjs` changed.** They now land in the
  call view and not in the old room page. Its step that clicks `voice-cam`
  finds nothing. That step was already inside a catch.
- **The manual checklist in the phase doc is open.**

## Phase 133 — polish: built, with seven open points

133-1 … 133-15 are built, record in
[phases/PHASE-133-POLISH.md](phases/PHASE-133-POLISH.md). The phase closed at
133-7 and reopened for the voice room. The voice room slices are built: an
adaptive stage, the scratchpad, a scenario sweep, and a measured height for
the camera grid, so that every participant stays visible. This closed the
deferred item about a four-tile call in a short window. 133-8 merged the tile list of the
stage into `railTiles`, which closed the stage-memo point of phase 131.
The shell has semantic tokens, a raised sidebar and channel header, one look
for hover, selected, unread, and focus, a one-row composer with a filled send
button, and a themed empty state. The sweep of 133-7 checked 15 themes on a
desktop and the green theme on a phone. Every change is in the client.

- **The "no channel open" screen was not seen in a browser.** A new account
  opens in the Parking Lot.
- **The composer of the thread pane was not seen in a browser.** It is
  narrower than the main one, and it must fit all four tools.
- **After a live resize from a phone width to a desktop width, the header
  measures 59px and not 56px.** A reload restores 56px. 133 does not cause it,
  and it is not investigated.
- **The channel header band stops 8px short of the scrollbar lane.**
  133-3 left it as it is.
- **The manual checklist in the phase doc is still open.**
- **The speaking highlight with five people was not seen.** It was seen with
  two people.
- **A voice room of more than five people was not swept.**

## Phase 131 — call rail: built, with two open points

131-1 … 131-11, record in [phases/PHASE-131-CALLRAIL.md](phases/PHASE-131-CALLRAIL.md).
In a call on a desktop, a 48 px column left of the sidebar is present for the
whole call. It carries the duration at its head, and microphone, headphones,
camera, share, settings, and leave at its foot. It shows one tile for each
participant and each screen share only while the call room is not the channel
on screen. On the phone, the call bar and the call view of 135-5 take the
place of the footer bar, and the sidebar runs to the bottom of the window. The sidebar lists no names under
the voice rooms, and a hover card on the row shows them. A voice room with
people in it shows a red record light. Every change is in the client. The live
probe ran on 2026-11-08 after 131-7, and all 25 checks passed. The manual
checklist in the phase doc is still open.

- **The phone list has no deafened state.** The rail and the room card show it.
  Since 135-5 the deafen button of the call view shows it in a call.
- **The phone list has no name list and no hover.** Touch has no hover. Since
  135-5 the call view of a room, before you join, shows how many people are
  there and a picture or initial for up to eight of them. The names show once
  you join. The phone drawer that reused the sidebar is gone since 135-1.

## Phase 130 — guest flow: built, with two open points

130-1 … 130-4, record in [phases/PHASE-130-GUESTFLOW.md](phases/PHASE-130-GUESTFLOW.md).
A member can open a temporary room alone from a `+` on the voice section of
the sidebar, and the guest links are one click away in the header of the room.
Every change is in the client.

- **The phone list has no quick-create `+` yet.** Its voice rooms sit behind a
  collapsed row, and the list has no section header to carry the button.
- **A member who is not the creator was not probed for the absence of the
  header button.** The condition is the expression that the members panel used
  before this phase.

## Phase 129 — seasonal: IN PROGRESS, with recorded trade-offs

129-1 … 129-25 are built. 129-26 onward is open. Record in [phases/PHASE-129-SEASONAL.md](phases/PHASE-129-SEASONAL.md).
An animated pixel scene peeks into the middle of the top header. Each of
six season keys has five scenes, and the `christmas` key shows seven scripted
scenes, which are nods to films and series (129-19). The `new-year` key also
shows seven scripted scenes: six nods to films, series, and a game, and a plain
fireworks show (129-20). The `winterfest` key shows eight scripted scenes, which
are nods to films and series (129-21). The `black-week` key shows nine scripted
scenes about money and sales, which are nods to films, series, and a game
(129-22). A visit holds one of them,
and it is never the scene of the last visit of the same key (129-15). The
always-on hours rotate through the scenes of the key every 35 s. The calendar
is: Christmas from 1 to 26 December, no season from 27 to 30 December, New Year
on 31 December and 1 January, and Winterfest from 2 January to 7 February
(129-19). Late Autumn runs from 16 to 22 November, and no season runs from 6 to
15 November (129-22). Black Week runs from the Monday before Black Friday to
Cyber Monday, and its dates move with the year. On its days it comes before the
fixed seasons, so in some years it takes 22 November from Late Autumn and
1 December or 2 December from Christmas (129-22). The bar scene of Black Week
shows twice as often as the other eight (129-22). A gap of 21 days in a common
year separates two of the other seasons.
A date in a gap shows one of ten scripted neutral scenes, which are also nods
to films and series (129-12, 129-18). On the evening of 24 December and on New
Year's Eve, the scene stays up from 20:00 to 05:00. There is a switch per device and a server
switch on the admin settings tab. A visit of a season scene comes at most 16
times in a local day on one device, and at most 10 of them start before 18:00
(129-7, 129-9). The neutral scene has its own rule: at most two visits from
08:00 to 12:00 and two from 16:00 to 24:00, at least 20 minutes apart, and only
while the chalk window has focus (129-16, 129-24).
A phone in zuckermode shows the scene in a row above the conversation list
(129-11). The classic phone layout and the header of a phone show no scene.
A headed season demo in the ui-sweep skill shows one scene on a fake date (129-17).
Open: 129-26 and later, which tune the five keys that have rows, one key in
each slice, in this order: spring-bloom, green-season, midsummer,
harvest-festival, spooky-season. Late Autumn runs eight scripted nods to films
and series (129-23, 129-25).
Open cleanup: the scene engine in `web/src/season/scene.ts` still has branches
for snow roofs, snow on pines, frozen lakes, and chimney smoke. They key on
`winterfest` and `new-year`, and no row reaches them now. The `late-autumn`
entries of `PALETTES` and `CANOPY` and the `late-autumn` case of `isLeafless`
are in the same state (129-23). Thirteen props (`barrel`,
`boat`, `bridge`, `cabin`, `clock`, `flag`, `gift`, `house`, `ice`, `lamp`,
`snowball`, `snowman`, and `tower`) are in no row. The branches and the props stay for the
tuning slices. After the last of them, remove what no row uses, or use it.

- **A change by an administrator reaches other clients on their next page
  load.** `GET /api/auth/config` is cached with `max-age=60`, so the delay is
  one minute at most. A `welcome` payload field or a WebSocket broadcast is the
  fix if it grates.
- **The cap on visits is for a device and a local day.** A person with two
  devices gets 16 visits on each. Clearing `chalk.season.visits.v1` from
  localStorage gives visits again.
- **A neutral window is lost if no visible tab checks inside it, at or after the
  target time.** The neutral scene has no cap and no gap. It has one random
  target time in each window, and a missed window does not move. The log is
  `chalk.season.neutral.v1`.
- **The date check runs once a minute.** A tab can show the scene of the old
  season for up to one minute after midnight changes the season.
- **The header of a phone shows no scene, and neither does the classic phone
  layout.** At 390 px only about 30 px of the header middle remains. A second
  header row would change the header height. This holds in the always-on hours
  too. Only zuckermode has a scene on a phone, in the row of 129-11.
- **A phone in zuckermode gets fewer visits.** Only the list screen claims a
  visit, so a user who stays in a conversation gets fewer. A visit that the
  user leaves by opening a conversation still counts.
- **The row moves the list.** When the row opens or closes, the rows below it
  move by 48 px over 1.2 s. A tap in that moment can land on a different row.
  This is the accepted cost of a row that goes away.
- **The always-on hours run a 12 fps loop for nine hours** while the tab is
  visible. `requestAnimationFrame` pauses in a hidden tab.
- **The what's-new entry of phase 129 was rewritten in place.** A person who
  already marked it as read does not see the new text.
- **The calendar and the always-on hours are for the Northern Hemisphere.**
  chalk reads only the local date.

## Phase 116 — what's new: COMPLETE, with one hand step at release time

116-1 … 116-2, record in [phases/PHASE-116-WHATSNEW.md](phases/PHASE-116-WHATSNEW.md).
The picture ask's timer fix, and the per-phase what's-new note with its
stored "read" tick. Verified on a live stack (12 checks).

- **`WHATS_NEW` in `web/src/whats-new.ts` is pruned by hand.** It should hold
  the last release or two; when cutting a release, drop entries older than
  that. The `/release` skill does not remind you yet.

## Phase 115 — flair: COMPLETE, with two recorded trade-offs

115-1 … 115-6, record in [phases/PHASE-115-FLAIR.md](phases/PHASE-115-FLAIR.md).
The animated mode, off by default: flame, wave, avatar frames, banner drift.
Unit-tested per slice, the server slice end to end against a database, and
the whole thing verified on a live stack (31 checks, including reduced
motion).

- **A changed frame reaches other people on their next reconnect or reload,
  not live.** It rides the user directory, like a display name, and there is
  no push for it. Recorded as accepted in the phase doc; a `profile_changed`
  push is the fix if it ever grates.
- **Frames are drawn on the `<img>` itself** (outline and box-shadow), so a
  call tile's circular picture gets a circular ring for free but the feed's
  one-line avatar gets none by rule. Also recorded there.

## Phase 114 — roster order: COMPLETE, with two recorded trade-offs

114-1 … 114-6, record in [phases/PHASE-114-ROSTERORDER.md](phases/PHASE-114-ROSTERORDER.md).
Channels within a group by creation, by activity or by hand; groups by hand;
the menus on every device and drag-and-drop on the desktop. All of it lives in
`prefs.roster`, with no wire or schema change. Since 114-5 the default sort is
the newest message first, and an account that stored `created` keeps it.
Since 114-6 the channel list holds its order while the mouse pointer is over it.

- **A keyboard action that hides or moves a channel keeps the held order.**
  If the pointer stays in the list, the order stays until the next pointer
  leave (114-6).

- **Hiding a channel drops it from its group's hand-written order** on the next
  write, and un-hiding appends it at the bottom. That is the phase's own rule
  ("the write side never lets a list grow") costing the reader something; the
  fix, if it grates, is to prune against membership rather than visibility.
- **Read the phase's 8 KiB note before adding anything else to
  `prefs.roster`.** `prefs_set` caps a patch at 8 KiB, every roster write
  ships the whole roster object, and this phase is what put *lists* in there.
  The write path prunes and size-checks; a new key should not assume room.

## Phase 106 — channel names: built, awaiting the live-stack checklist

106-1 … 106-3, record in [phases/PHASE-106-CHANNELNAMES.md](phases/PHASE-106-CHANNELNAMES.md).
Two items stay open there:

- **A democratic channel cannot be renamed.** `update_channel` is owner-only
  and answers `unilateral_forbidden` in democratic mode; the `rename`
  proposal type is not built.
- **The live-stack checklist** at the end of the phase doc — the store's
  rename path has no DB-backed test, so the migration and the push to every
  member are only proven against a running stack.

## Phase 82 — signed channel-key wraps: COMPLETE, but conditionally

82-1 … 82-10, record in [phases/PHASE-82-SIGNEDWRAP.md](phases/PHASE-82-SIGNEDWRAP.md).

It closes the phase-81 audit's C-01 **only where `CHALK_WRAP_SIG_REQUIRED` is
on**. Since 82-10 it defaults to true, so new deployments are covered — but
`chalkctl update` preserves an existing `false`, so a deployment predating phase
82 keeps its migration window until its operator runs `chalkctl wrapsig enable`
(after `chalkctl wrapsig status` says READY). Until then a server can still
substitute a key on a channel no current-build member has opened. **Never
describe C-01 as fixed unconditionally.**

Two follow-ups remain open:

- The **end-to-end run against a live stack** (checklist at the end of the phase
  doc) — the only exercise of the real Postgres upsert guard, and worth doing
  before a release carries this.
- The guest path: links minted before 82-7 stay unsigned until they expire.

## Phase 83 — signed sealed envelopes: COMPLETE, with recorded caveats

83-1 … 83-8, record in [phases/PHASE-83-MSGSIG.md](phases/PHASE-83-MSGSIG.md)
(the trust-model revision, the six-revision review series with Gate 0 opened
on the R20-conditioned pass, and a per-slice record of every decision).
Under the revised model — chalkd honest, the host untrusted for persistent
storage, MITM-toward-home detectable — the phase delivers: signed sealed
envelopes for messages, edits and reactions with fail-closed typed verdicts;
append-only edit revisions with client-verified chains; identity generations
linked by signed certs; atomic first-responder key rotation with the
`rotation_required` send gate; the server-identity pin with the inner sealed
channel and re-pin wall; and D.6's client-observed roster notices with the
frozen diff-before-reshare ordering. Closed 2026-08-23 after a 16/16
full-stack smoke run.

Caveats that remain open (all in the phase doc's slice record):

- **Guest sends are unsigned** (render `(unsigned)`; since 80-17 a guest
  opens signed envelopes on receive), and a guest cannot
  clear the rotation gate — a member's next send does.
- **Edit envelopes re-sign text only**; attachment bindings stay anchored in
  the original envelope through the revision chain.
- **Reactions are not rotation-gated** (an emoji re-sealed under the old key
  in the due window is an accepted residual).
- **The user-facing phrase-rotation flow is not built** — 83-4 shipped the
  primitive (`publishRotatedIdentity`) and all verification, but nothing
  calls it in production yet: rotating means a new phrase, re-wrapping every
  channel key and the auth seed. Since 142-3 the server refuses a
  `publish_identity` that replaces an identity, so the flow needs a server
  change too, with the password and a TOTP code. Its own phase when wanted.
- `proto.MinSigningBuild` is pinned to `v0.8.0` — the release that ships
  phase 83 must actually get that tag, or the constant needs the one-line
  fix before cutting it.

Phase 98 (big rooms) stays gated: it was sketched against fanout's
membership layer and needs a re-sketch against this design, then its own
review, before any code.

## Phase 85 — operational logging

Shipped (85-1 … 85-4, record in [phases/PHASE-85-OPLOG.md](phases/PHASE-85-OPLOG.md)),
with two items left at the end of that record: the live-stack run of the
connection snapshot, and the missing off switch for Caddy's access log.

## Phase 104 — the desktop app: released in v0.8.3, Windows in v0.8.5

An Electron shell around the server's own page, record in
[phases/PHASE-104-DESKTOP.md](phases/PHASE-104-DESKTOP.md). All four slices
are in: window + server picker + link routing + permission policy +
screen-share chooser, tray and close-to-tray, the OS idle clock as the
presence source, packaging + the `desktop` release job + the update notice.
Verified on Linux against the dev stack and the packaged binary. v0.8.3
was the first tag to run the desktop job: Linux and macOS archives and the
signed `SHA256SUMS.desktop` published; the Windows job failed on the
runner's GNU tar (fixed for v0.8.4), then on a Unix-only execute-bit
assertion in the tests (fixed for v0.8.5, the first tag whose Windows job
can reach packaging). Open:

- **One-click self-update (phase 105) is built** — signed sums and the
  verifier, the side-by-side updater on all three platforms, preferences,
  check-now, resume after a quit, rollback. The release key is made and
  pinned; the first signed release is the next tag. Not yet exercised on a
  real Mac or Windows box; the phase's own checklist says what to try first.
  The Windows shortcut retarget has not been run by hand.
- The signing secrets for Windows exist since 2026-12-08
  (`tools/make-signing-cert.sh`). The native Windows app is signed from the
  next release on. macOS is unsigned/ad-hoc (right-click → Open);
  macOS passkeys need a native module; Linux reports no screen lock; GNOME
  shows no tray without an AppIndicator extension.
- The 104-1…3 manual lists in the phase doc have only been run on Linux.
- 104-5 (2026-08-26) fixed the shell staying *away* after a Mac slept —
  `locked` is derived per read instead of latched — from source reading
  alone; the phase doc's 104-5 checklist is the confirmation on a real
  Mac, and its log lines are what to read if it recurs.
- 104-6 (2026-08-29): the pop-out call window froze the shell (Electron has
  no Document Picture-in-Picture; the feature is now switched off so the
  page takes its plain pop-up path) — reproduced and fixed with the
  Playwright-Electron probe on Linux; the shaped-window part is unverified
  in a real call on macOS/Windows.
- 104-7 (2026-08-29): pop-outs are top-level windows (no `parent`), so a
  Mac can keep one on a second display — the two-screen check in the phase
  doc is still to run.

## Phase 65 — web push: IN PROGRESS, 65-1 to 65-9 and 65-11 to 65-13 built

65-1 is built: migration 0063 and `internal/store/push.go`. 65-2 is built:
the `internal/webpush` package. 65-3 is built: the push config, the VAPID key
pair in `chalkctl`, and `chalkctl push`. 65-4 is built: the three push frames
on the sealed WebSocket and migration 0064. 65-5 is built: the dispatcher
sends a push for each new message that the instance published, and the threat
model has its section on third parties. 65-6 is built: the service worker, its
build, and the `no-cache` header for `sw.js`. 65-7 is built: the page registers the
worker and reconciles the browser subscription at every welcome. 65-8 is built: the push
part in Settings > notifications calls `enablePush` and `disablePush`. 65-9 is built: a click on a notification opens the chat, also from a closed app and on the phone. 65-11 is built: the switch `CHALK_OUTBOUND_IPV4_ONLY`. 65-12 is built: the log shows the reason that a push service gives for a rejected push. 65-13 is built: the Topic header of the message push is `chalkmsg`, not `chalk`, because Apple answered BadWebPushTopic. The manual device checks and the optional 65-10 (a "hide details" lock-screen mode) are open. Record in [phases/PHASE-65-PUSH.md](phases/PHASE-65-PUSH.md). The plan
was revised on 14 November 2026 after a review against the threat model. A
subscription belongs to a login session and goes with it. The VAPID key and
all subscription frames travel only over the WebSocket. Guests cannot
subscribe.

- **Accepted property:** there is no per-channel mute for push. Notification
  rules are sealed, so the server cannot read them, and the service worker
  cannot drop a push without risking a revoked subscription on iOS. A channel
  muted in chalk still pushes under scope `all`.
- **Superseded in the iOS app by phase 164:** push there is on by default.
  Browsers keep the opt-in.
- **Open:** all real-device checks (an iPhone on a deployed HTTPS instance,
  Android Chrome, desktop Chrome or Firefox). The list is in the phase doc
  under "Decisions from 65-9". The `notificationclick` handler of the worker has no automated test. The probe covers the page side only.
  No automated test covers the path from a real NOTIFY to a real push service,
  because the sender refuses loopback addresses.
  The iPhone check includes this: chalk shows under Settings > Notifications
  only after the permission prompt. It is not in the main list of apps.
- **Open:** SMTP mail does not obey `CHALK_OUTBOUND_IPV4_ONLY`.
- **Open:** with the switch on, the connection to the push service of Apple
  works on the production host. The service answered 400 (BadWebPushTopic) to
  a message push. 65-13 changes the topic. The device check is open: after
  the deploy, a chat message pushed to a locked iPhone must arrive, and the
  log must have no `push: send to subscription` line.
- **Accepted property:** the badge in a push counts unread DM channels and
  pending friend requests only, at most 99. The app also counts mentions and
  threads and corrects the number when it opens.
- **Accepted property:** the push cooldown is in the memory of each process.
  A restart resets it, and messages that different instances publish are
  counted apart.
- **Resolved in 65-4:** each subscription row holds the VAPID public key it
  was made with, and the dispatcher lists only rows that match the current
  key. 65-5 must pass the current key to `ListPushSubscriptionsForUsers`.

## Phase 87 — message reminders: built, open items remain

Slices 87-1 to 87-9 are built. [phase-log.md](phase-log.md) has the summary.
Without push on, nothing fires while chalk is closed. The reminder plays the
cue of a new message. A cue of its own for a reminder is open. It needs a new
sound file in each theme, which only the project owner makes, so it is not code
work. The browser checks of 87-3 to 87-6 passed in part on a desktop viewport. These
manual checks stay open:

- 87-3: the phone viewport (the inline mark and the long-press menu).
- 87-3: the cap message at 25.
- 87-3: a reminded message that is gone.
- 87-4: the head button and the panel on a phone viewport, with swipe back.
- 87-4: a jump to a message that is not loaded (the crawl).
- 87-4: a reminder whose channel is gone.
- 87-5: the app badge of an installed chalk, and the dot on the phone head button.
- 87-6: the sound at the due time, the banner close from another device, the settings row, do-not-disturb, and the privacy screen.
- 87-8: a real push through a push service to a closed browser and to a phone.
- 87-8: a real click on the notification (the focus-or-open branch of the worker).
- 87-8: the online case end to end. Only the unit test covers it.
- 87-8: a phone.

These limits of 87-7 stay open:

- The wake set of a user is not created when another device subscribes to push,
  until one device sends the frame again at the next welcome or change.
- The rows of a user in the soft-delete state stay until the purge. The sweep of 87-8
  skips them.
- The due times are visible to the server and in the database for a user with
  push on. `docs/threat-model.md` records this, in the section "Reminder wake
  records".

These limits of 87-8 stay open:

- A reminder that fires by push stays pending in the sealed set until a device
  opens chalk. It then fires as overdue, with the sound and the banner, unless
  the user came in through the click on the notification.
- An open device that is idle or hidden counts as not online after presence
  demotes it. The server then pushes while the page also fires the reminder.
  The shared tag makes one notification replace the other on that device.
- If the operator turns push off later, the sweep does not run. Old wake
  records stay until the subscriptions of the user go.
- The push service sees a high-urgency push at the due time.
- A push that fails is not sent again, because the claim deletes the record.

Record in
[phases/PHASE-87-REMINDERS.md](phases/PHASE-87-REMINDERS.md).

- **Observation:** the rules sync, the peer-audio sync, and the pin sync keep
  their first instance across an account change in one page load. They also
  lose a send that is made on a closed socket. The reminders sync does neither.

## Phase 93-3 — the resizable thread pane: designed, not started

The thread pane's edge as a drag handle, width stored per device in
`display-prefs.ts`, design at the end of the slice section in
[phases/PHASE-93-WIDTH.md](phases/PHASE-93-WIDTH.md). It copies 33-4's
interaction but deliberately not its storage, and the design records a live
hazard it must fix on the way in: a second `useDisplayPrefs` mount in one tab
clobbers the first instance's fields, because `update()` merges onto its own
`prev` and persists the whole object. Read the design before building it; three
questions in it are scuq's to answer.

## Next candidates, none started

Each is fully planned in its own doc; read it before designing anything in the
same space.

- **Ties** (86, [phases/PHASE-86-TIES.md](phases/PHASE-86-TIES.md)): say "this
  answers that" across an interleaved channel without quoting — a sealed
  per-user side record on the reactions pattern, drawn as a gutter mark plus a
  hover connector. Still open, but read its 9 August 2026 note first: phase 107
  shipped quoting, so the document's framing as *the alternative to* quoting is
  out of date. What a tie does that a quote cannot — point at a message too far
  back to reprint — is unchanged, and is the reason it is still on this list.
- **A local idle agent** (90, [phases/PHASE-90-IDLEEXT.md](phases/PHASE-90-IDLEEXT.md)).
- **Large rooms** (98, [phases/PHASE-98-BIGROOMS.md](phases/PHASE-98-BIGROOMS.md)):
  per-sender streams for rooms past the 64 cap — **stale since the
  2026-08-09 trust-model revision** (it was sketched against fanout's
  membership layer); needs a re-sketch against the new phase 83, then
  its own review, before any code.
- **An iOS wrapper app** (136, [phases/PHASE-136-IOS.md](phases/PHASE-136-IOS.md)):
  in progress. Slice 136-4a is built (2026-11-16): the APNs sender package in
  `internal/apns/` and its config values. Slice 136-4b is built (2026-11-16):
  a `kind` column on the push rows, the sealed frame `push_subscribe_apns`, the
  fan-out to both senders (reminders included), and the sender that chalkd
  builds. Slice 136-4c is built (2026-11-16): `chalkctl push apns set` and
  `clear`, the `apns` line of `push status`, and the key kept on `init --force`,
  `update`, and restore. Slice 136-1 is done (2026-11-16): on an iPhone, a call
  continued through an app switch and a screen lock in the shell, so the gate
  passed. The call held for more than 5 min in each case, and
  the shell has no `PushManager` and no `Notification`. Slice 136-2 is built
  (2026-11-16): the server address screen, the navigation rule, child windows,
  downloads, safe areas, and the app icon. The follow-up of 136-2 (the server screen in the look of chalk, and a web view that
  shrinks above the keyboard) is not checked on the device. Open: two 136-2 device checks (the
  Settings toggle, which phase 141 replaced, and the recovery-phrase
  print window) and one measurement (a passkey sign-in in the shell).
  Slice 136-3 is done and checked on a device (2026-11-16): the page reads the
  mark of the app, hides the call note and the Home Screen push hint there, and
  mutes the microphone and turns the camera off on a phone call. Two points
  are open: if WebKit fires `mute` for a phone call, also in Safari, and if the
  page script runs during the call or only on return. It is unknown which of the
  two signals caused the mute. Slice 136-5a is built (2026-11-16): Web Inspector in Debug builds only, a deployment
  target of 17.0 (not measured on iOS 17 to 27.1), ignore rules for signing files,
  and a manual `ios` CI job for the Swift tests. Slice 136-4d part 1 is built
  (2026-11-16): the receiver side of the push crypto and the payload text, with
  tests. Part 2 is built (2026-11-16): the bridge between the app and the page, the
  device keys, the tap path, and the push settings in the app, with tests. Part 3 is
  built and checked on a real iPhone with the APNs sandbox (2026-11-16): the notification
  extension decrypts a push and shows the real text, the badge follows the unread count of the
  page, and the page claims "away" in the background so that chalkd sends a push, and a tap on a notification
  opens the chat. Open in 136-4d:
  a push through the production APNs key, and a follow-up that compares the stored key with the key of the device (now the page
  uploads the registration again after each welcome). The rule that chalkd sends no push to a user
  with a device online stays per user, so an online desktop suppresses the push to the phone.
  While Xcode is attached, a swipe does not close the connection of the app, so the server keeps the
  user online. The first upload (136-5b) succeeded on 16 November 2026. Open for the account: the TestFlight processing and the internal TestFlight test of 136-5b. Slice 136-10 is built (2026-12-26): the release workflow uploads the iOS app from GitHub when the iOS sources changed. The dry run passed, and the first upload (0.16.3 (154)) is done. The upload with the API key of the Developer role works. The build number is now the UTC time of the run (`date -u +%y%j%H%M`), not the run number. Open: the encryption questions of that build, an install from TestFlight, and a check that push works (`aps-environment` `production`). The certificate and both profiles expire on 2027-12-26: make a new certificate, then new profiles, then update the four `IOS_*` secrets. 136-5c is replaced by 136-10. Also open: the device checks. The Beta App Review sign-in is done (phase 139: a review instance with
  no TOTP step, ready on 2026-12-26). The export compliance decision is made (2026-11-16, standard
  encryption). `ios/Info.plist` has no `ITSAppUsesNonExemptEncryption` key, because the first upload
  failed with it set to `true` and no code. Open owner steps: answer the
  encryption questions in App Store Connect for each build in line with the decision. Optional follow-up:
  if App Encryption Documentation (App Information) yields an approved code, put
  `ITSAppUsesNonExemptEncryption` set to `true` and `ITSEncryptionExportComplianceCode` into `Info.plist`, and the per-build question goes away. Also check the
  annual self-classification report for mass-market encryption (what applies and when it is
  due). Decided 2026-12-26: France is excluded from availability, so no French
  declaration is necessary. Decided 2026-12-26: the owner is not a trader (EU DSA).
  Open, with a date: the owner checks the report before 1 February 2027. The status
  is UNVERIFIED, because a 2021 BIS rule possibly removed it
  (`ios/appstore/README.md`, section "United States"). Installs that last
  longer than 7 days need it too. In the Home
  Screen web app the call still pauses in the background, and the call view
  says so. In the app the call continues, and the view does not say so.
  Slice 136-7 is built (2026-12-25): the owner decided on
  2026-12-25 to prepare an App Store release. The privacy manifest
  (`ios/chalk/PrivacyInfo.xcprivacy`) and its test (`tools/ios_privacy_test.go`)
  exist, and so do the privacy policy (`docs/privacy.md`), the support page
  (`docs/support.md`), and the drafts for App Store Connect with the review
  notes (`docs/app-store.md`). The reason codes of the manifest were not
  checked against the page of Apple. The screenshots are done (2026-12-26,
  `ios/appstore/screenshots/`), and the text of each field is in `ios/appstore/`.
  The project is at 0.16.3, build 1. Open: the entries in App
  Store Connect, the App Review submission, the archive and the upload of 0.16.3, a check that `aps-environment` of the archived app is
  `production` (the entitlements file says `development`), and guideline 1.2.
  The client has a function to report a message (phase 162), and the review
  notes claim it. The client has a button to block a user (phase 163), and the
  review notes claim it.
  Guideline 4.2 stays a risk. The privacy label is decided (2026-12-25): the
  manifest declares six data types (see `docs/app-store.md`).
- **A native macOS app** (138, [phases/PHASE-138-MACOS.md](phases/PHASE-138-MACOS.md)):
  in progress. Slice 138-1 compiles on the Mac (Debug build of 29 November
  2026). Its stop conditions passed on 1 December 2026: items 1 to 5 of the
  checklist ran on macOS 27.2.1 (arm64) with a debugger attached, and the
  stop rule is not triggered. Item 4 needs no native throttling measure and no
  native call engine on this result, with that debugger caveat. A driver run
  on 1 December 2026 (ad-hoc build, no debugger) confirmed it for 5 min each of
  covered, hidden, and minimized. It also showed that a hidden page with no call
  stops (timers stood still up to 448 s in an 11.5 min run), and that `WKPreferences.inactiveSchedulingPolicy =
  .none` keeps it running for 10 min. Slice 138-2a set it. Longer runs,
  battery power, and sleep are open. The plan has two milestones. Milestone A removes Electron from macOS. Milestone B
  follows it with native push (138-8), mute (141-3), and passkeys if a path
  exists. The installed Electron updater swaps the native app into place. The
  floor of the native app is macOS 26. Macs with an earlier macOS lose the
  desktop app. The swap loses the server pin and the local verification
  records, and the owner accepts this. Open: item 14 of the checklist, the picker of item 5, item 17 in the
  rehearsal of slice 138-11a, a Developer ID build, and `xcodebuild test` for the `chalk` scheme on the Mac. A wrong https
  address (a site that is not chalk) was saved and loaded on the Mac. On iOS
  the code showed no exit from such a page, and a single saved server opened
  again at each start. Slice 141-5 (probe before save) is built. Nobody ran
  it on a device or on the Mac. If calls, audio while hidden, or screen share fail with no public API
  path, the work stops and the owner decides. Slice 138-2 is split into 138-2a and 138-2b. Slice 138-2a is built. It sets the floor 26.0, the executable
  `chalk`, the test target `chalkMacTests`, and a CI step. It adds page recovery, `chalkShell`, the
  scheduling setting, and plain http to loopback in a Debug build. On 2 December 2026 the macOS suite passed 41 tests in 5 suites, and the
  iOS suite 120 tests in 20 suites in the simulator. On 2 December 2026 the owner checked four things in the running app. Plain http to a loopback chalkd worked, with no App Transport Security exception. Switch server from the page and recovery of the main window worked. The first start after the rename of the executable showed no keychain dialog.
  Open in the running app: the recovery of a child window (only the code shows it) and the hidden-page run with the setting. When the app is ready, the owner tests the first local build in daily use for some days. That is the hidden-page run. Slice 138-2b is built: the View menu with zoom and reload, the spell check, the icon, native print, and no Help item. The window position needs no code. The shared tests now save settings through `SettingsStore` and leave no file in the preferences folder. On the Mac the macOS suite passed 55 tests in 9 suites, and the iOS suite 124 tests in 21 suites. The owner checked all but print in the running app. Open: print in the running app, including the print window of the recovery phrase. Slice 138-7 is recorded, and it needed no code. On 3 December 2026 the owner checked download, upload, and external links in the running app, and all worked. Passkeys fail in the app, because WebKit refuses WebAuthn for a server domain that the build does not list. The owner accepted this as a limit. Slice 138-3 is built: a close hides the window, a Dock click shows it, and a menu bar item has Open chalk, Switch Server…, and Quit chalk. Check for Updates comes with 138-10b. The app has no setting that turns hide on close off. On the Mac the macOS suite passed 59 tests in 10 suites, and the iOS suite 124 tests in 21 suites. On 3 December 2026 the owner checked the icon, hide on close, the Dock click, the menu items, close in full screen, and quit in the running app, and all worked. Messages and a call with audio continued while the window was hidden. The Dock badge is slice 138-6, and banners are slice 138-5. Slice 138-4 is split. Slice 138-4a is built: idle and lock detection through `window.chalkDesktop` with the shell mark `chalk-macos/<version>`, in Swift only, with no page change. On the Mac the macOS suite passed 66 tests in 11 suites. On 3 December 2026 the owner checked the idle state, the lock, and the unlock in the running app, and all worked. The Settings away section shows in the Mac app. Not checked: a second device that sees the owner as away. Open: sleep and wake (item 14), and print in the running app. Slice 138-4b is built. It changes the page in both native Apple apps, Mac and iOS: `nativeAppPresent` is true for the iOS mark and the macOS mark, and the page replaces each passkey action with one line that says passkeys do not work in the chalk app and that the user must use a browser. It covers Settings, the "use a passkey instead" login, the passkey offer after recovery, and invite registration. The list of passkeys stays, so the user can remove one. On 3 December 2026 the owner checked Settings in the Mac app: the note shows, and a browser still shows the add button. Not checked: the login note, the recovery offer, the invite screen, and the iOS app. Nobody measured passkeys in the iOS app. The owner chose to include it, because the WebKit rule is the same. Slice 138-5 added a `Notification` shim in Swift, with no page change. The page notifications become Notification Center banners, and a click shows the window with the channel open. On the Mac the macOS suite passed 77 tests in 12 suites. On 3 December 2026 the owner checked it in the running app: a mention shows a banner while the window is hidden, and no banner shows while the owner reads that channel in a visible window. Finder and the Dock show the right icon since a fix in slice 138-2b. Open: the Notification Center banner shows a generic icon. The cause is unknown. The owner tried many resets, a new icon, and a copy in `/Applications` on 3 December 2026, and set the banner icon aside. The next test is the first notarized release on a Mac that never had a chalk build. A separate identifier moves the app storage, so the user signs in again, and the owner decides this with the signing in 138-9b. Also open: the notification settings of the Mac app show "this browser cannot receive push.", and slice 138-8 words it for the app. The `Notification` shim of 138-5 always replaces the page
  object. Slice 138-6 is built. The Dock icon and the menu bar item show the count of items that need the user. The web view has neither `navigator.setAppBadge` nor `clearAppBadge`, so the app defines both. The page needed no change. On the Mac the macOS suite passed 82 tests in 13 suites. On 3 December 2026 the owner checked it in the running app. After a mention in another channel, both marks showed 1. Both cleared when the owner opened that channel. Not checked: the privacy screen, and a badge without a number. A keychain dialog after a rebuild is a suspected cause of a stuck
  sign-in. Slice 138-10b tested it: after one Always Allow, an update of the Developer ID app shows no dialog (see below). Slice 138-9 is split. Slice 138-9a is built: the job `native-macos` in `release.yml`, `tools/macos-native-package.sh`, and the change to `tools/desktop-changed.sh`. The archives have an ad-hoc signature and stay a workflow artifact. On 3 December 2026 the same command line ran on the Mac build host, and the build and the script checks passed. Not checked: a run on GitHub, and Xcode 27 on the runner image. Slice 138-9b is built: the job signs the app with the Developer ID Application certificate, notarizes it, and staples the ticket. The owner stored five release secrets on 3 December 2026, and the same command lines passed on the Mac that day. Open: the first run of the job on a `v*` tag, which also tests Xcode 27 and the keychain steps on the runner, and the banner icon test with the signed app in `/Applications`. Slice 138-10 is split. Slice 138-10a is built: the core of the self-update in Swift, with no menu and no dialog, and the test that both apps pin the same release key. On the Mac the macOS suite passed 95 tests in 18 suites, and the desktop suite 64 tests. Slice 138-10b is built. It has the check 20 s after the start and every 24 h, the update entries in the chalk menu and the menu bar item, and the dialogs. It also has the relaunch, the download offer, the stored version that the user rolled back from, and the cleanup at start. On the Mac the macOS suite passed 100 tests in 20 suites. On 3 December 2026 the owner checked an update from a prepared `chalk.app.next` and a rollback with two Developer ID builds, and both worked. After one Always Allow, an update showed no keychain dialog, because both builds have the same designated requirement. Not checked: an update from a GitHub release, the download offer for a folder without write access, and the daily timer. The release test needs the native archives of slice 138-11a. Slice 138-11a is built and ships with the next release. It moves the Electron macOS archives to the native app, and it needs macOS 26. It also imports the servers of the Electron app at the first start, and a rollback to the Electron app skips the native version there. On 3 December 2026 the rehearsal on the Mac passed. An Electron 0.12.4 copy updated to a native 0.15.0 from a local feed, and the rollback returned to Electron. The macOS suite passed 104 tests in 21 suites. The rehearsal did not cover three cases. They are a `/Applications` folder that is not writable (item 17), the server import on a Mac with empty native settings (tests cover it), and macOS below 26 (accepted). Two checks stay open until the release. The first is the first GitHub run of `native-macos` with signing and notarization. The second is a real update of the native app from a release. The first GitHub run, for v0.14.2, failed at the Xcode step. The label `macos-latest` has no Xcode 27. The switch to the native Mac app comes with v0.14.3 (see "Slice 138-11a"). Slice 138-12, a compact title bar for the Mac app, was tried on 9 December 2026 and stopped, with no code. The Mac app keeps its normal title bar. Open: Debug builds with an ad-hoc signature crashed while the app started, from the second start on under the same bundle identifier, in `MacUpdateController.start()`. The cause is unknown, and unknown if a release build is affected (see "Tried: 138-12 compact title bar (stopped)"). Slice 138-11b
  removes the darwin code of Electron one release later.
- **A native Windows app** (151, [phases/PHASE-151-WINDOWS.md](phases/PHASE-151-WINDOWS.md)):
  in progress. Slices 151-1 to 151-3, 151-3b, 151-4, 151-4b, 151-5, 151-6, 151-6b, 151-6c, 151-6d, 151-6e, 151-7, 151-8, 151-9, 151-10, and 151-11 are built: the server screen (an HTML page
  in WebView2 since 151-3b), the
  WebView2 window, the bridge to the page, the link and permission rules, page
  recovery, window memory, the tray, hide on close, one app for each session,
  Ctrl+Shift+S, toasts, the taskbar badge, the Start menu shortcut, and child windows for the call pop-out, with 90 tests that pass. On 8 December 2026 the owner checked the tray, the close with the check box off, and Ctrl+Shift+S by hand, and accepted the server screen of 151-3b. A probe closed the last check of 151-3 on 8 December 2026: a second start from the Start menu, while another app has the foreground, shows the window of the running app and starts no second process. Automated probes
  signed in the existing Windows test account with a password and a TOTP code
  on 8 December 2026. The manual checklist has one open item: a redirect. An automated
  probe checked a call with a second account on 8 December 2026: audio both
  ways, and video from the browser to the Windows app. On 8 December 2026 the
  owner checked screen share, the camera of the Windows side, an external
  link, the zoom keys, and a download by hand, and all worked. The passkey through Windows
  Hello is deferred. It is not a blocker, and it can run later on real
  hardware. Slice 151-4b did the sound device checks in the virtual machine (see below). Slice 151-5 shows each page notification as a Windows toast, and `navigator.setAppBadge` shows a red count on the taskbar button. On 8 December 2026 an automated probe checked both, and the owner checked a toast and its click by hand. Two checks of 151-5 are open. The first is typing into the page after the window returns from the tray or from minimized. The second is a toast click after the app quit, which the app does not handle, as the Electron app does not. Slice 151-4 gives the page the idle and lock state through `chalkDesktop.idle`. A probe in the virtual machine checked the 15 s push, `get`, the unsubscribe, and Win+L with the unlock. Three signals are open for real hardware: a display that goes off, a change of user presence, and a resume from standby. Open: users reported that the Electron Windows app prevented standby. The likely cause is the `AudioContext` that `web/src/notify/player.ts` keeps running for the whole session, and the virtual machine could not confirm it. Run `powercfg /requests` on real hardware with chalk open after one notification sound. See "Open: standby with chalk open" in the phase file. If sign-in or calls fail in WebView2, the phase
  stops and Electron stays. Slice 151-6 switches `documentPictureInPicture` off in WebView2, and the owner checked the camera and screen share pop-outs by hand. Slice 151-6b moved the clock of the camera pump and of the mic gate into a worker, because a hidden page slowed the pump to about 1 tick/s. Open: the frame rate that a peer receives while the page is hidden is not measured. Slice 151-6c gives the pop-out a frame with no title bar: a move strip, resize from all edges, square corners, an edge in the theme color, and a close button. The owner checked it by hand. Slice 151-6d opens the "pop out all" window at the size of its tiles, not at 80% of the screen, and the owner checked it with a camera tile and a screen share tile. Slice 151-7 removes the Electron Windows build from the release. It adds the job `native-windows` and the script `tools/windows-native-package.sh`. The job ships the native app under the names of the Electron archives. The script ran in the virtual machine, and the job ran on GitHub for v0.15.0 and signed both exes. Slice 151-8 built the update core: the Ed25519 check, the sums parser, the disk layout, and the signer check, with 125 tests that pass. Slice 151-9 added the update entries in the tray, the hand-over, the rollback, and the import of the Electron server list. On 8 December 2026 two Debug builds updated and rolled back in the virtual machine against a fake release. The hold on the next release is lifted, v0.15.0 shipped the native app on 8 December 2026, and the rehearsal of the update paths is open. Slice 151-10 closed three gaps that a parity review found against the Electron app. The app opens the server that was opened last. After the page has loaded, a failure to reach the server returns to the server screen, and the server stays in the list. F11 switches full screen, and the Fullscreen API of the page works. Escape leaves page fullscreen, and Ctrl+Q quits. The app saves the window placement after each move, resize, and maximize. On 8 December 2026 the virtual machine showed F11, page fullscreen, Escape, and Ctrl+Q. With chalkd stopped, it showed the server screen with "Could not reach localhost (ConnectionReset)." 128 tests pass. The start rule is covered by tests and not yet seen in the app. The owner set the secrets `WIN_SIGN_PFX_B64` and `WIN_SIGN_PFX_PASSWORD` on 8 December 2026, and the job signed both exes of v0.15.0. The certificate is self-signed, and SmartScreen can still warn. Open: the rehearsal of the update paths with a real release on GitHub. It covers these items: Electron to native, native to native, a rollback, the import from a real `desktop.json`, a rollback into an Electron folder, and a download from GitHub itself. The first run of the job on a tag is done. Slice 151-4b gives the page the Windows default sound devices through `chalkDesktop.audio`. In a call with the mic on the system default, a change of the Windows default mic moves the call to the new mic. The pickers name the Windows default and mark the default and communications devices. On 8 December 2026 the virtual machine showed this with a virtual cable device as second mic and speaker. The mic hot-plug checklist of phase 122 passed there, and the `AudioServiceSandbox` switch (122-2) is not needed in the Windows app. The checks on real hardware are open: a USB headset that is plugged in and unplugged, and Bluetooth. Slice 151-11 removed the `win32` code from `desktop/`, right after v0.15.0 and not after one release cycle. Electron copies that are installed on Windows keep their own code and still update into the native app. An emergency Electron build for Windows needs a revert now. The choice of an output device in a call is not recorded as measured. These gaps against the Electron app stay open as accepted differences or later work:
  - The Electron settings close-to-tray and the update-check choice do not carry over. The native app has no update-check toggle, and Electron has one on its server page. The window bounds and `notifiedVersion` are not imported either.
  - The native app has no menu bar and no About dialog. The version shows on the server screen and in the tray tooltip.
  - The main page shows the right-click menu of WebView2. Electron showed none.
  - Printing is not measured: Ctrl+P, and the print of the recovery phrase in a child window.
  - The server list holds 20 servers at most, and Electron has no limit. A Release build drops http addresses, also on import, and Electron allows http to loopback.
- **Self-service account deletion** (161, built, ships in v0.16.1, manual checks open). Apple
  guideline 5.1.1(v) says that an app that lets a user create an account must
  also let the user delete it in the app. All three slices are built. The store
  routine and migration 0069 (161-1) also fixed the admin purge for a user with
  a DM. The endpoint `DELETE /api/auth/account` and the announcements to the
  other members (161-2) come with the same announcements in the admin purge.
  The web page (161-3) is **Profile**, **Security**, **delete account**. The
  iOS app shows it because it loads the server page. On the review instance of
  phase 139 the deletion accepts the password alone (decided 2026-12-25),
  because the reviewer has no TOTP code. Open: delete an account in the iOS
  app on a device, on a review instance with the password alone, and while the
  user is in a voice call. Confirm that the other members see the departure
  and the new owner, and that the next send rotates the key. See
  [phases/PHASE-161-ACCOUNT.md](phases/PHASE-161-ACCOUNT.md) and
  [phases/PHASE-139-REVIEW.md](phases/PHASE-139-REVIEW.md).
- **Report a message** (162, built, ships in v0.16.1). Apple guideline 1.2 expects a way
  to report offensive content. A member reports one message to the operator,
  and can choose to share its decrypted text. The server stores a shared text
  in plaintext, as the reporter gave it, and cannot check it. All three slices
  are built on 2026-12-25: the server (162-1), the menu item and the dialog
  (162-2), and the reports tab of the admin panel (162-3). The operator lists
  and resolves reports there, and goes to the sender in the users tab to block
  or delete the account. Open: the look of the dialog in the phone sheet and of
  the tab on a phone width, the retention of resolved reports, no notice to the
  administrator of a new report, no count badge on the tab, and no word to the
  reporter of the outcome. The block of a user by a user is phase 163. See
  [phases/PHASE-162-REPORT.md](phases/PHASE-162-REPORT.md).
- **Block a user** (163, built, ships in v0.16.1). Apple guideline 1.2 expects a
  way to block abusive users. All three slices are built on 2026-12-25. A DM
  refuses a send from a user whom the other member blocked (`dm_blocked`), and
  a push does not reach a blocker (163-1, committed). The block actions are in
  the message menu, the friends panel, and the roster name menu, with the
  friend-remove fix (163-2, committed). The client collapses the channel
  messages of a blocked user, with a show button, and drops their sounds,
  banners, and title blinks (163-3, committed). Not checked: the phone
  sheet, the long press on the roster, the phone layout of the collapsed row,
  and the stop of sound and banner in a browser. Open: the conversation list
  and the sidebar previews and unread counts still show the newest message of a
  blocked user, search results show their messages uncollapsed, a blocked user
  can still add the blocker to a channel with `add_member`, edits and reactions
  in a DM are not refused, the client of a blocked user shows the blocker as a
  friend until it loads the friend list again, and a block has no visible
  effect for a user who shares no channel. See
  [phases/PHASE-163-BLOCK.md](phases/PHASE-163-BLOCK.md).
- **The SFU seam** (voice design Slice I) for rooms too large for a mesh.
- **Governance `set_config` proposals.**
- **Database-credential hardening** (99, [phases/PHASE-99-DBCREDS.md](phases/PHASE-99-DBCREDS.md)):
  move the DB secrets out of the env file and `/proc/environ` into
  encrypted systemd credentials (or eliminate the app password via
  peer auth — the phase's first question), zeroize in-memory copies,
  one-command rotation. Commissioned as the R18 mitigation alongside
  phase 83's D.6 roster notices.

Two deliberate exclusions:

- The hover card's **device line** (92-3) is designed and deliberately
  unbuilt: showing a friend which device you are online from crosses a privacy
  line `AggregateUserState` currently draws for us, so it needs an opt-in before
  it ships. Reasoning in
  [phases/PHASE-92-HOVERCARD.md](phases/PHASE-92-HOVERCARD.md).
- **Federation is not a candidate.** Phase 88
  ([phases/PHASE-88-FEDERATION.md](phases/PHASE-88-FEDERATION.md)) is a declined
  design, not a plan awaiting a builder, gated on 83 if it is ever reconsidered.
  Read it before re-proposing the idea — it also records what already works
  across deployments without any of it.

## Deferred cleanup, all verified still open

- On a fresh device, the previews in the conversation list show "[encrypted
  message — key not available yet]", also after the user opens a channel. They
  decrypt only after the app restarts. Found on 2026-12-26 in the screenshot
  runs in the iOS simulator. The cause is unknown.
- On an iPad, the app uses the desktop layout, and opening a channel focuses
  the composer. The on-screen keyboard then comes up. Found on 2026-12-26 in
  the screenshot runs.
- `RegisterFromInviteScreen` still registers passkey-first
  (`navigator.credentials.create()`), out of step with the auth-v2 password +
  TOTP flow every other entry point uses. In the native apps the page shows a
  note in place of the register button (slice 138-4b).
- `auth_backup_code` is dormant: migration 0040 creates it and
  `store/auth_v2.go` has `ReplaceBackupCodes` / `ConsumeBackupCode` /
  `CountUnusedBackupCodes`, with no caller anywhere. Drop table + funcs.
- The threads dot's server total is only re-synced on a debounced refetch;
  threads whose inbox rows this client doesn't hold still lag until then
  (`threadsNeedingYouCount` corrects only held rows).
- The camera choice (`device-prefs.ts` cameraId) has the same stale-id weakness
  the mic had before 63-3 (Brave re-randomizes deviceIds per session;
  late-plugged devices unmatched). Fix the same way: persist the label, resolve
  via `voice/device-resolve.ts` at capture time.
- **122-2 is not needed for the native Windows app.** 122-1 makes a mic that
  will not open a visible, retried, logged failure (`mic capture (...)` lines
  in the voice diagnostics). The Windows app is now a native WebView2 app
  (phase 151), and the hot-plug checklist passed there on 8 December 2026 in
  the virtual machine with a virtual device: no restart and no refused
  capture. A USB headset and Bluetooth are still open (151-4b). The Electron
  app is no longer built for Windows (151-11), so the
  `disable-features=AudioServiceSandbox` switch would have no Windows build
  to apply to. If a real device in the Windows app ever needs the switch, it goes into the browser arguments of the WebView2 environment (`BrowserArguments.cs`). It does not go into `desktop/src/main.ts`. Record: [phases/PHASE-122-MICSWAP.md](phases/PHASE-122-MICSWAP.md).
- The client's windowed attachment backfill (App.tsx `listAttachments` effect,
  `GET /api/attachments`, `CHALK_ATTACH_FETCH_WINDOW_HOURS`) is redundant since
  fetch_history started carrying attachment refs on the page itself; drop the
  effect, the endpoint, the `ListAttachmentsForChannelWindow` query and the env
  knob together.
- `docker/Dockerfile`'s frontend stage runs `npm run build` without
  `NODE_ENV=production`, so released images ship unminified bundles with inline
  sourcemaps. Costlier since 52-2 (the MediaPipe chunk is 153 KB minified vs
  737 KB as shipped).
- Phase 128 has an open owner decision. An audit of the public workflow logs on 2026-12-26 found that the `image` job wrote SLSA provenance with the account email of the pusher. The job printed it in the logs of 46 runs, and it is attached to every image published to GHCR with provenance. The workflow now has `provenance: false`. On 2026-12-26 the owner deleted the logs of the 46 runs with the GitHub API. None of the 46 logs can be downloaded, and a rescan of all run logs on GitHub found the email in none of them. The owner must decide about the published images that were pushed before `provenance: false`: rebuild or delete them. Deployed servers need the old versions for rollback, so the images stay for now. Details are in
  [phases/PHASE-128-TOOLCHAIN.md](phases/PHASE-128-TOOLCHAIN.md).
- Phase 128 left five items open on purpose:
  - Preact 10.29.8 to 11.x (major release, its own phase with a UI sweep, because Preact 11 no longer appends `px` to numeric style values).
  - `stasel/WebRTC` 157.0.0 to 159.0.0 (needs a call test between two real devices, and the iOS build is in App Review).
  - `@types/node` 26 (major release, follows a Node major upgrade).
  - Node 26 as the build image (wait for patch releases).
  - The `test/e2e` suite (its specs predate auth v2).

  Reasons are in the Deferred section of
  [phases/PHASE-128-TOOLCHAIN.md](phases/PHASE-128-TOOLCHAIN.md).
- `chalkctl init --force` takes `WRAP_SIG_REQUIRED` from `DefaultConfig`, which
  is `true`. If the chalkctl config file of an updated deployment has no such
  key, `init --force` turns the requirement on. 65-3 handled the same problem for
  push: `update` writes `PUSH_ENABLED=false` to the config file. No such
  backfill exists for `WRAP_SIG_REQUIRED`.
- `TestInnerSealedChannelEndToEnd` in `test/integration/innerchan_test.go`
  fails at HEAD with "no session". It dials without a session cookie, and the
  WebSocket upgrade has required a session since 09b-5. The test in
  `test/integration/push_ws_test.go` shows how to send the cookie.
- `web/build.mjs` never removes old hashed files from `web/dist`. A dev tree
  collects them (933 MB here), and chalkd embeds all of them (a 991 MB dev
  binary). Release builds start from a clean checkout and are not affected.
  Workaround: empty `web/dist` before `node build.mjs`.
- `docs/wire-protocol.md` is stale. It lists `chalk_sid` and `presence_set`,
  and it lacks `ping`, the `inner_*` frames, and the push frames. Do not
  rewrite it from itself. `internal/proto` and `web/src/proto.ts` are the
  authority.
- `SweepVoiceOrphans` in `internal/store/voice.go` deletes only the rows with
  the instance prefix of the running chalkd. If the instance ID changes at a
  restart, the rows of a chalkd that stopped without cleanup stay. Such a row
  stays in the roster, counts toward the room limit, and refuses a join of the
  same user from another device. This was observed on the development stack. It
  is not checked if a production instance keeps its ID. It is a server defect
  outside phase 140.
- Slice 140-8 of phase 140, screen share from the phone, is deferred and not
  rejected. Decision of the owner, 29 November 2026: people use it very rarely.
  Nothing is built. It is not part of the first release of the native engine.
  Viewing the shares of other people works. The web call in the web view of
  iOS 27 in the simulator shows a share button, so `getDisplayMedia` exists
  there. It is not tested if a share from the web view works on an iPhone. If
  it works, the switch (140-9d) takes it away until 140-8 is built. The design
  is in the phase doc, section "140-8 design".
