# Phase 143 — iosplace: the iOS shell keeps your place and the feed scrolls without jumps

A plan to keep the place of the reader after the iOS page restarts.
The plan also measures the jumps of the chat feed on a phone, and then reduces them.
The design was written on 29 November 2026.

**Status: in progress.** Slices 143-1, 143-2, 143-3, 143-4a, and 143-4b are built, and the simulator checks are done (29 and 30 November 2026). A device run of 143-3 is recorded, in part, and some device checks passed (30 November 2026). The owner passed the device check of 143-4a on 30 November 2026, and the watch of the place at the bottom (test 2C) stays open. Slice 143-4b is built and checked on the simulator. The owner approved it on 30 November 2026 and passed its device check on 1 December 2026, with the limits in its slice record.
**Tag:** `#ios` → `tools/where.sh -g ios`. The paths of this phase are on the `#ios` line of `docs/tags.md`.

Line numbers in this document are a snapshot of 29 November 2026.
The working tree then held uncommitted 140-4 work in `ChalkWebView.swift` and `ContentView.swift`, so those numbers can move.
A slice must read each range again before an edit.

---

## Problem

On iOS, WebKit draws the chat.
The user selected two problems, and a native shell around the page.

Lost place:

- `webViewWebContentProcessDidTerminate` reloads the page at once, also in the background, and with no limit.
- The page saves no channel and no scroll position, so a phone starts at the conversation list.

Scroll feel:

- The page corrects the feed by hand with `scrollTop` writes.
- The prepend and held-row writes run at any time, also during a touch or a glide.
- The hypothesis is that these writes stop or shake the glide. No device run has shown this yet.

Messages, keys, and the message list stay in the page.
No message text and no key crosses to Swift, so phase 140 keeps its decision and the trust model does not change.

## Order

Slice 140-9 (the release switch) is independent of this phase.
Each slice starts only when the user asks for it.

## Division of work

| Part | Owner | Reason |
| --- | --- | --- |
| When to reload, how often, and the cover during a reload | Swift | The page is dead at that time. |
| Which channel and which row | Page, `localStorage` | It needs no bridge, and it also works in Safari and the installed web app. |
| Touch and glide phase of the inner scroller | Measured first (143-3) | Decide after a device run. |

## Design

### 143-1: recovery in Swift

- Add `ios/chalk/PageRecovery.swift` (slice 138-2a moved it to `ios/Shared/`), a pure struct with no WebKit import. It returns `reloadNow`, `waitForForeground`, or `giveUp`.
- In the background, the app waits and reloads once when the scene is active again.
- After three terminations in 60 seconds, `giveUp` calls `onStopped`, which shows the server screen. The text says that the page stopped repeatedly.
- Show a plain cover from the termination until the new page has the theme. The cover has the ground color of the theme (decision of the owner, 30 November 2026).
  Do not use a snapshot of the page, because a snapshot holds message text.
- If the reload fails, hide the cover.
- At a termination, call `callEngine?.park(crashed: true)` and `callScreen?.reset()`. Call `callEngine?.stop()` only at `giveUp`. The plan named `stop()` and `reset()` at each termination. The code differs, see the 143-1 record.
- Set `scrollView.bounces = false` on the main web view. The document does not scroll on a phone (135-4).
- Add `ios/chalkTests/PageRecoveryTests.swift` (slice 138-2a moved it to `ios/SharedTests/`).

Files: `ios/chalk/ChalkWebView.swift`, `ios/chalk/ContentView.swift`, `ios/chalk/PushRegistrar.swift`, `ios/Shared/AppModel.swift`.

### 143-2: the page keeps your place

- Add `web/src/chat/place.ts` and `place.test.ts`. A place holds user ID, channel ID, row seq, offset, at-bottom flag, and time.
  The functions parse, save, expire after 24 hours, and reject a bad shape or another user.
- `MessageList` reports the place from `keepRef` and `pinnedRef`. It already computes both on scroll (`MessageList.tsx:799-810`).
  It writes at most once per second, and again on `pagehide` and on `visibilitychange` to hidden.
- Clear the place when the reader opens the conversation list, parks, signs out, or leaves the phone width.
- On the first `channels_loaded` of a page load, restore the channel and set `zuckerScreen` to `chat`.
  Restore only on the phone layout, and only if the channel still exists and is not a voice channel.
- The restore uses its own reducer action, `restore_place`. It freezes the unread window like `set_active_channel`.
  It unparks, because every session starts parked (53-1).
  It runs only while `activeChannelAutoPicked` is true, and it leaves the flag true.
  The flag gates only the automatic join of a voice channel. A restore never targets a voice channel.
- A push or reminder target wins: no restore while `pendingOpenRef` holds a target, and a later `chalk-ios-open` replaces the restored place.
- Extend `LandingTarget` with `place`. It must go through `landingTarget`, `landingHoldNeeded`, `anchorGap`, and `scrollToAnchor`.
  At the bottom, the normal landing applies. Otherwise the saved row and offset win over the divider.
- If the row is not loaded, request older pages with the existing `LANDING_PAGE_LIMIT` of four. Past the limit, use the normal landing.
- A place applies once. The first touch ends it through the existing `release` handler.

Files: `web/src/components/MessageList.tsx:235-367, 604-661, 792-1022`, `web/src/chat/history-paging.ts`, `web/src/components/App.tsx`, `web/src/notify/ios-push.ts`, `web/src/state/reducer.ts`, `web/src/state/types.ts`.

### 143-3: measure the scroll (gate)

- Add a Debug-only recorder. It logs each `scrollTop` write with its source (prepend, keep, anchor, smooth), the touch phase, and the distance.
  The recorder is Swift-side only (`ios/chalk/ScrollProbe.swift`), as a user script. It is not in the web bundle, and the page code did not change.
- Add a Debug-only Swift sensor. It finds the inner `UIScrollView` below `webView.scrollView` by public type and logs `isTracking` and `isDecelerating`.
  It only reads. It uses no private class name.
- The user runs four cases on the phone:
  - Scroll up fast through three pages.
  - Let images load above the reader.
  - Receive a message at the bottom.
  - Open the keyboard.
- Write the result to this document. `ScrollProbe` stays until the place at the bottom (test 2C) is settled. Then delete both recorders.

### 143-4: change what 143-3 shows

This is the planned change, if the hypothesis holds:

- Add a pure `scrollPhase` rule to `history-paging.ts`: touching, gliding, or idle, from touch events and `scrollend`. If `scrollend` does not exist, use 120 ms without a scroll event.
- Outside the landing phase, hold the keep correction while the phase is not idle, and apply one correction at idle.
- Do not delay the prepend correction. A delay shows the wrong rows. Request older pages earlier instead, with an `IntersectionObserver` root margin of two screens.
  The 143-3 result contradicts this line. The simulator shows that WebKit takes back a write during a touch or a glide. An earlier request alone does not help. The owner approved the split into 143-4a and 143-4b on 30 November 2026.
- On a phone, use an instant follow for a new message instead of `smooth`.
  PHASE-79 records that after the key-ready refetch, the late append went through a smooth `scrollToEnd`.
  On the phone the view did not move.

Use the Swift sensor as the phase source only if 143-3 shows that the page events are wrong.
If the hypothesis fails, stop after 143-3 and ask before a different change.

## Rejected

- A native message list. It must redo rows and landing code, and it moves plaintext to Swift.
- Swift writes to the inner scroller. WebKit owns that view, and two writers conflict.
- The place in the Keychain or in `UserDefaults`. It needs an app release and adds no safety. IndexedDB already holds the space keys.
- A message cache on disk. The slow start was not selected, and stored plaintext needs its own security design.

## Later candidates

The user did not select these parts. They are not in scope for this phase.

- A native cover until the first paint, and a faster start.
- The keyboard frame and its animation from Swift.
- Haptics.
- Scroll to top on a status bar tap.
- A native image viewer. It moves decrypted picture bytes to Swift, so it needs a threat-model change first.

## Slices

| Slice | Content | Status |
| --- | --- | --- |
| 143-1 | Recovery in Swift: `PageRecovery`, a plain cover during a reload, `bounces = false`. | built, simulator checked, device checks open |
| 143-2 | The page keeps your place: `place.ts`, the restore action, and the `place` landing target. | built, simulator checked, device checks open |
| 143-3 | Measure the scroll with a Debug-only recorder and a Debug-only Swift sensor. This slice is a gate. | built, simulator result recorded, device run recorded, in part |
| 143-4a | The follow rule: `follow.ts`, no write during a touch or a glide, and an instant follow of a message on a touch screen. | built, simulator checked, device checked, 2C watch open |
| 143-4b | Older pages: requested early, added at rest, and the row under the top edge put back. | built, simulator checked, device checked (with limits) |

## Paperwork

All text goes through scraibe.

The index row in `docs/phase-log.md`, the line in `docs/tags.md`, the entry in `docs/open-items.md`, and the line in `docs/threat-model.md` are written.

Per slice:

- `docs/phases/PHASE-143-IOSPLACE.md`: the status of the slice and the device checklist.
- `docs/phase-log.md`: the row stays in progress until the phase ships.
- `docs/tags.md`: the paths of the new files.
- `docs/threat-model.md`: one line in 143-2 for the channel ID and row seq in `localStorage`.
- `docs/open-items.md`: the open slices and device checks.
- `CHANGELOG.md`: one entry each for 143-1, 143-2, the tap change of 143-2, 143-4a, and 143-4b, in the group `Fixed`. Slice 143-3 has none.

## Verification

Each slice runs the full chain: `go build`, `go vet`, `gofmt -l .`, `go test ./...`, then in `web/` `npx tsc --noEmit`, `node test.mjs`, and `node build.mjs`.
A Swift slice also syncs to the Mac build host and runs `xcodebuild test`.

- 143-1: unit tests. On the phone, kill the WebContent process from the Debug build with the app in the foreground and in the background.
- 143-2: unit tests for the place, the reducer action, and `landingTarget`. Run the existing `unread-landing.mjs` and `reentry-landing.mjs` probes for regression.
  Then use the phone: read mid-feed, end the app, and open it. Repeat with a push tap, a new user, and a deleted channel.
- 143-3, 143-4a, and 143-4b: the same four phone cases before and after, with the counts in this document. The probes run Chromium and cannot prove WebKit.
- State each device check that did not run as open.

## Slice record: 143-1

### What was built

- `ios/chalk/PageRecovery.swift` (now `ios/Shared/PageRecovery.swift`) is a pure struct with no WebKit import. `terminated(at:background:callWaits:)` returns `reloadNow`, `waitForForeground`, or `giveUp`. `becameActive()` answers true once for each wait.
- The third termination inside 60 seconds returns `giveUp`. In the background, the rule returns `waitForForeground`, and the app reloads when it becomes active.
- `ios/chalk/ChalkWebView.swift`: the coordinator shows a plain cover from the termination until `didFinish`. The cover is a `UIView` on the web view. `ContentView` only passes `onStopped`. The color of the cover is described under "The color of the cover".
- `bounces` is false on the main web view.
- `ios/chalkTests/PageRecoveryTests.swift` (now `ios/SharedTests/PageRecoveryTests.swift`) tests the rule.
- `ios/chalk/GroundRule.swift` holds the rule for the color of the cover. `Palette` in `ios/Shared/ServerScreen.swift` is no longer private.

### The color of the cover

The cover has the ground color of the theme (decision of the owner, 30 November 2026).

- While a page is on screen, the coordinator reads the color by KVO from `underPageBackgroundColor`.
- It keeps the last color, because the dead page has none.
- Before the first page, the color is `Palette.ground` of the server screen.
- At `didFinish`, the cover stays until the body of the new page has this color and the page painted two frames. `GroundRule.script` checks this through `callAsyncJavaScript`, for 2 s at most.
- A fallback in Swift lifts the cover after 3 s, for a page that does not answer.

Reason: the theme is a preference that the server syncs. It arrives after the load. At `didFinish`, `underPageBackgroundColor` still has the color of the old page.

Rejected after a measurement: lift the cover when `underPageBackgroundColor` matched. This showed a white frame for about 30 ms to 60 ms, and then the default green for about 0.1 s.

Simulator evidence: frames of a screen recording, color at the left edge.

- Themes green, light, and catppuccin-mocha, system in light mode. At the kill, the screen changed once to a plain frame of the theme color. Then it changed once to content 0.75 s to 0.95 s later. No frame was white or green.
- A live theme change in the page (snazzy-light), with another theme on the server: the cover had snazzy-light. It lifted after 2.8 s.
- A second kill came 0.75 s and 0.9 s after the first. The cover came back in the color of the theme. No other color was on screen. Each wait has a number (`coverWait`), so the end of an old wait cannot lift the cover of a newer page.
- The give-up rule and the tap rule ran again after the change. The tap rule passed 2 of 2 runs.
- 106 Swift unit tests passed.

### Deviations from the plan

1. A parked call (140-9b, it waits 30 seconds) reloads at once, also in the background. Otherwise the call would always end.
2. The plan said `callEngine.stop()` and `callScreen.reset()` at each termination. The code calls `park(crashed: true)` and `reset()`, and calls `stop()` only at `giveUp`.
3. `PushOpenRouter.pageStopped()` is new. After a crash, `loaded` stayed true, and a tap went to the dead page.
4. `AppModel.pageStopped()` is new, because `loadFailed` says "Could not reach".
5. `didFail` (after the commit) also hides the cover.
6. The Mac app (`MacWebView`) has the same unlimited reload. It is not changed, because the plan does not name it.

### Simulator checks

Setup: iPhone 17 simulator, iOS 27.2, Xcode 27.2, an isolated chalkd, 29 and 30 November 2026.

- A kill of the WebContent process in the foreground: the page reloaded, and the same row came back.
- A kill in the background: 0 websocket connects until the app was opened, then 1, and the same row.
- A kill in the background during a native call, alone in the room, after more than 20 s. The app reloaded at once, without the user. The page was connected again and back in the room 1 s later (new row in `voice_participants`).
- Three kills inside 60 seconds: the server screen showed "The page of localhost stopped repeatedly. Open the server to try again." Opening the server again restored the place.

### Not run

A real device.

## Slice record: 143-2

### What was built

- `web/src/chat/place.ts` and `place.test.ts`. The key is `chalk.place.v1`. A place holds user ID, channel ID, row seq, offset, the at-bottom flag, and the time.
- The action `restore_place` must unpark, because every session starts parked. A restore runs only from the phone list screen, on the first `channels_loaded` with a known user, and in the same tick as the dispatch.
- The place clears when the list opens, on park, on sign-out, and on leaving the phone width. A record that is expired or of another user is ignored and not deleted. The app deletes the place of a deleted channel or a voice channel.
- If the row is missing, the next later row stands in.
- A restore runs only while `activeChannelAutoPicked` is true. The plan said that the restore keeps the flag true so that it never joins a call. The flag gates only the automatic join of a voice channel.
- A target that arrives after a restore replaces the place. `/?open=` wins over the place.
- A reload in a chat now opens that chat again on a phone. The probes `reentry-landing.mjs` and `unread-landing.mjs` go to the list before their reload. `unread-landing.mjs` now reads `CHALK_BASE`.

### Random walk

Run on 30 November 2026, with 4 accounts and 5 chats.

- Three groups of 640, 150, and 60 messages from 2 to 3 senders, with pictures.
- Two 1:1 chats of 200 and 80 messages.
- The server page is 50 rows. 92 of the 640 messages are thread replies, so the first page has 19 rows.

Each step of the walk does one of these: switch chats, swipe, end the app, or kill the page. A kill happens in the foreground or in the background.
In about two of three steps, another account sends 1 to 8 messages meanwhile. Then the walk compares chat, top row, and offset.

- First run, 36 steps: 31 with the same row (largest difference 1.0 px), 4 at the bottom, 1 past the limit.
  The limit is four pages. That step loaded back to seq 346 for place 299, as designed.
- After the change of the cover, 10 of 10 steps: 9 with the same row and 1 at the bottom.
- No step opened a wrong chat.
- Two more runs sent 8 messages with pictures into each of 4 chats while the reader was mid-feed. The row and the offset stayed the same (0 px).
- The app ended 50 ms to 1300 ms after a chat opened (6 runs). The app showed the list or that chat, never another one.
- If the app ends about 0.7 s or less after a chat opened, it can start on the list. The page writes the place up to 1 s later.

- Longer walk, 60 steps, after the change of the cover. The same row came back 49 times (largest difference 0.9 px), and the bottom 11 times. There was no other result.
- Rotation: in landscape the phone is wider than the phone layout, so it shows the desktop layout. The app clears the place. After the turn back to portrait, the list is on screen. A kill in landscape starts in the parking lot. Phase 145, slice 145-1, changed this: a phone on its side now gets the phone layout and keeps its place. This bullet records the 143 result.
- iPad (A16) simulator, portrait: a kill reloads the page and starts in the parking lot. The place in an open chat was not checked there, because the script of the check failed.

### A tap that arrives while the page loads

This defect is older than phase 143 (136-4d).
WebKit calls `didFinish` before the page listens for `chalk-ios-open`.
In 6 of 6 runs, the event came 33 ms to 49 ms before the listener. It also came before the load event. Three runs were before the change, and three after.
A tap that reached the app in that time was lost.

- The app also leaves the target in `window.chalkIOSOpen` (`PushOpen.slot` and `PushOpen.script`).
- `installIOSOpenListener` takes the target when it starts, and `App` puts it into `pendingOpenRef`.
- After the change, 3 of 3 runs opened the tapped channel with the same event order.
- The runs reloaded the page after a crash. A real notification tap and a real cold start did not run.

### Simulator checks

Setup: as in 143-1, a channel of 260 rows with pictures, an unminified bundle.

- Row 215 at offset 45.8 px came back at 45.8 px after the app ended and opened again.
- Row 75 needed three older pages. The offset was -17.0 px before and -16.2 px after.
- A place at the bottom reopened at the bottom.
- A place older than the limit of four pages (row 1) landed normally at the end.
- Another user, a deleted channel, a record 24 h and 1 ms old, and a list that was opened: each started on the list.
- A place in a voice room: the app started on the list, deleted the place, and joined no call.
- A sign-out deleted the place, and a later move to the background did not write it again.

### Tests

- 105 Swift unit tests passed, with all changes. The Release build and the Mac build succeeded, and the Release binary holds no scroll probe.
- The web suite passed with 2191 of 2191 tests.
- Regression probes in Chromium: `reentry-landing` and `unread-landing` gave the same results on HEAD and on the 143 builds.
  `reentry-landing` also failed in setup by a click timeout in some runs, on both builds (HEAD 1 of 3, phase 143 2 of 5). The cause is unknown. It happens before the measured part.

### Not run

A real push tap, a place in an open chat on an iPad, and a real device.

## Slice record: 143-3

### What was built

- `ios/chalk/ScrollProbe.swift` (`#if DEBUG`) holds the recorder and the sensor. It is not in the web bundle, which differs from the plan: the page needs no code.
- Read the result with `await chalkScroll.report()` in the Web Inspector. The bundle must not be minified, because the source of a write comes from the function names on the stack. Source `prepend` also labels any write that the recorder does not know.
- `scrollend` exists in WebKit on the simulator.

### Simulator result

- A fling up through pages: 5 prepends in each of 3 runs, all in the phase gliding. In 15 of 15 cases the offset 60 ms later was lower by the whole correction. The runs wrote 2301 px and took back about 2300 px. The fifth write was 423 px, and WebKit took back 423 px to 453 px.
  The `restoreKeep` write in the next frames (778 px to 982 px) was also taken back.
  The sentinel stays in view, so all older pages load in a cascade, and the reader ends at the first row of the channel.
- A slow drag with a finger down: 5 of 5 prepend corrections, phase touching, taken back.
- Control with no finger, offset set by script (2 runs): the same 2301 px prepend write and 778 px keep write stayed.
- A run before these recorded no writes. It is not counted, and the reason is unknown.
- Live messages at the bottom (5): the automatic `scrollToEnd` of the `ResizeObserver` moved 35 px to 59 px, and the smooth `scrollToEnd` moved 0 px. The phase was idle.
- Keyboard: a height change of 396 px, one automatic write, and the feed stayed at the bottom.
- Images above the reader with the finger still: not exercised. No write happened, because the pictures had their size already. This is open.

### Device result

The run used an iPhone 17 Pro, a Debug build, on 30 November 2026.
The group had 400 messages and 33 pictures. One run was recorded, with hard flicks up.

- Five prepend writes came in 2.4 s. Each wrote 2287 px to 2355 px, in the phase gliding.
- Four of the five writes were taken back in full within 13 ms to 50 ms. The feed ended at a negative or near-zero offset in the next one to three frames.
- The fifth write came 2 ms before the phase became idle. It stayed.
- A `restoreKeep` write during the glide (2053 px) was taken back. A `restoreKeep` write at idle (1311 px) stayed.
- The feed height went from 4154 px to 24919 px, about six pages. Five pages loaded in a cascade in 2.4 s.
- `scrollend` exists on the device.
- The page-side touch flag was wrong in no case that matters. At one write, the page said touch and the native phase said gliding.

This matches the simulator result.
The decision on 143-4 is still open.

Not shown in this run:

- Images that load above a finger that stays down. No write happened in the run.
- A new message at the bottom.
- The keyboard.

The owner passed these checks on the phone:

- A call in the background.
- Forgetting the place (list, close, reopen, and sign out).
- The sideways checks of phase 145 (tests 8 and 9 in the record of 30 November).
- The place after the end of the app and a reopen mid-feed, in a group and in a 1:1 chat. The phone was an iPhone 17 Pro (30 November 2026).
- A forced stop of the page in the foreground. The page filled its memory until iOS ended it. The screen was plain and had the color of the theme, and then the same row came back.

These checks are still open:

- A stop of the page in the background. The owner used the phone heavily in the background for 10 minutes, and iOS did not end the page. A stop in the background did not occur, so the check did not run.
- A real push tap. The test server has no APNs key.
- The iPad.

### Open: the place at the bottom (test 2C)

This point is intermittent. It does not hold the phase.

- Once, the app ended and opened again in a group of 400 messages. The feed was near message 373 and not at 400.
- A second try showed a saved place with `atBottom` true. The fault did not come back.
- The owner reports similar behavior now and then on the released version. That version has no place, so an older cause is possible.
- The simulator did not reproduce the fault. The runs were 7 reopenings of a chat that was opened fresh, at four connection speeds. In 3 runs a finger scrolled to the bottom. Touches during the load did not reproduce it.

The cause is unknown.
Slice 143-4a gives a mechanism that is reproduced on iOS: pictures that load at the bottom during a touch or a glide leave the feed above the bottom, and the place is saved with `atBottom` false.
The distance of six pictures (2082 px) is near the distance that the owner saw at 2C.
That this is the cause of 2C is likely, and it is not proven, because the fault was seen once and did not come back.
The owner passed the device check of 143-4a on 30 November 2026.
Three reopenings at the bottom ended at the newest message each time.
Three passes do not prove the cause, because the fault is intermittent.
The owner watches the place at the bottom for some days, and the point stays open.

### Defect found in the search: a growing row after a scroll event

This defect was found in Chromium (iPhone 14 emulation, local). Slice 143-4a changes this.

Conditions: the reader is at the bottom, a touch already released the landing anchor, and a row grows by 350 px. One scroll event of 1 px falls before the `ResizeObserver` of the same frame.

| Case | Result |
| --- | --- |
| Growth of 350 px, with the scroll event | 6 of 6: the feed ends 347 px above the bottom and stops following. |
| Growth of 60 px, with the scroll event | 0 of 6. The growth is below `PINNED_THRESHOLD_PX` (80 px). |
| Growth of 60 px or 350 px, without the scroll event | 0 of 12. |
| Landing phase not touched | 0 of 6. |

- In the 6 failed runs, a new message did not bring the feed back (382 px above the bottom). The place was saved with `atBottom` false.
- The scroll was synthetic (a write of 1 px).
- Cause: the scroll listener in `MessageList.tsx` sets `pinnedRef` from the distance to the bottom. It cannot tell a scroll of the reader from growth. Then `keepRef` holds the wrong row.
- If this defect is the cause of test 2C: unknown.
- Plain arrival of messages with pictures at three connection speeds: 11 of 11 stayed at the bottom.

The result of 143-4a is in its slice record.

### Conclusion

The hypothesis is that the writes stop or shake the glide. The simulator does not show this.
WebKit takes the write back while a finger or a glide is active.
This contradicts the line "Do not delay the prepend correction" in the plan of 143-4.
An earlier page request alone does not help, because the write still falls in a glide.

A candidate for 143-4 is not decided. It holds a fetched page out of the DOM until the scroll phase is idle. It requests the page earlier, and it holds the keep corrections until idle.
The device run gave the same result. The owner must decide before 143-4 starts.

## Slice record: 143-4a

### What was built

- `web/src/chat/follow.ts` and `follow.test.ts`: the rules for the follow and for the rest of a scroll (`ScrollPhase`, `bottomOffset`, `leavesBottom`, `isScrollInput`).
- `MessageList.tsx` uses them. The keep correction (a held row in mid-feed) is unchanged.
- `.claude/skills/run-chalk/follow-bottom.mjs` is a Chromium probe with 31 checks.
- Desktop is affected too, not only the phone.

### The rules

1. Only a movement of the reader ends the follow: an offset at least 80 px above the last real bottom offset (`bottomOffset`). A slow move up does not take the bottom along. Growth of a row does not end the follow.
2. While a finger is down or a glide runs, a reader who follows gets no write. The write comes at rest. It is checked again up to four times, 150 ms apart.
3. A new message is followed at once on a device with a coarse pointer, and smooth elsewhere, as before.

Details:

- Rest means no finger and 150 ms with no movement. It does not mean `scrollend`, because the device recording shows `scrollend` inside a glide.
- A scroll event up to 500 ms after a write of the list, with no input of a person, does not end the follow. A wheel, a mouse press, and a key that scrolls count as input. A key that types text does not.
- The place is saved as at-bottom while the reader follows.

### Deviations from the plan

- The keep correction is unchanged. No measurement shows what is right when pictures load above a held finger.
- `scrollend` is not used.

### First version and its defect

The first version of 143-4a took the last offset near the bottom as the bottom.
It pulled back a reader who scrolled up slowly and stopped 81 px to 160 px above the end.
The probe showed gaps of 117 px, 120 px, and 120 px (desktop), each pulled to 0, in 3 of 3 runs.
`bottomOffset` changes this. The bottom is the last real bottom offset, and a view near the end does not move it up.

### Known change

With a finger held still, growth does not follow until the finger lifts. The old build followed in 3 of 3 runs.

### Evidence

Chromium, probe `follow-bottom.mjs`, final version (31 checks):

- Old build: it ran only the first 27 checks, and 6 failed. A growth of 350 px with a scroll event ended 347 px short, with a place that had `atBottom` false. Six growths in a row ended 2082 px short. One of the six failures is the new behavior "no write while a finger is down".
- Final version: all 31 checks passed.
- `reentry-landing`: 5 of 5 at the bottom again. `unread-landing`: 3 of 3 again. The web suite passed with 2204 tests.

iPhone 17 simulator, iOS 27.2, WebKit in the app. Rows grew by 250 px every 0.7 s during five flings at the bottom:

- Old build: stuck in 5 of 8 runs (136 px to 445 px short, place with `atBottom` false).
- First version: 0 of 8.
- Final version: 0 of 6. One more run overlapped another batch and does not count.
- Finger held still while 1230 px grew: the first version ended at the bottom in 3 of 3 runs. The final version ended at the bottom in one valid run. One more run possibly overlapped and does not count.
- A drag up leaves the bottom: the first version 3 of 3, the final version 2 of 2.
- Three drags up without growth stay mid-feed (final version): 2 of 2 runs (2400 px and 2413 px).

A first set of simulator runs is void, because a dialog covered the chat.
One batch of 270 s ended early at its time limit (5 of 7 runs each). It counts with the runs that finished.

### Not run

The simulator checks are all that this record holds.
The owner passed the device check of 143-4a on 30 November 2026 (see the checklist).
Still open: a finger held still while pictures load.

## Slice record: 143-4b

### What was built

- `web/src/chat/history-paging.ts` and `history-paging.test.ts`: `holdsPage`, `OLDER_MARGIN`, and `ROW_CHECKS_MS`.
- `MessageList.tsx` uses them.
- `theme.css`: the sentinel has the class of the cap.
- The server, the reducer, and the fetch are unchanged. The hold is in `MessageList` only.

### Design

- A page that arrives while a finger is down or the feed glides is not rendered (`holdsPage`).
  It is also not in `oldestSeq` and `historyComplete`, so the list requests no second page.
- At rest (`ScrollPhase.resting` of 143-4a, checked every 50 ms), the page joins.
- The correction uses the row under the top edge. The list takes it during the render before the page joins.
  It does not use the height difference, because that is wrong if a row grew since the last render.
- After a touch, the list checks the row again 16 ms, 100 ms, 250 ms, and 500 ms later.
  A touch or a scroll input ends the checks. An echo scroll event does not replace the held row.
- The list requests pages two screens early (root margin 200%), on every layout.
- The sentinel has the height of the loading line.
- Wheel and mouse are never busy, so a page joins at once on a desktop.

Plan changes:

- The slice does not use `scrollend`.
- The plan line "do not delay the prepend correction" was wrong, as measured.
- The slice gives one page for each rest. It does not give "one page for each scroll" as a counter.
  After a short page, a second page can follow at rest, until two screens are above the reader.

### Reproduction on the build of 143-4a

Build of 143-4a, iPhone 17 simulator, iOS 27.2, WebKit in the app, 400 messages, 50 loaded at the start.
Each frame was recorded. Skipped means never on screen between two messages that were.
10 runs of the first recorder, which samples before the layout of a frame:

| Case | Skipped | Pages |
| --- | --- | --- |
| Flicks, fast net | 237, 151, 236 | 7, 5, 7 |
| Flicks, medium net | 119, 118, 118 | 4 each |
| Flicks, slow net | 130, 130 | 4 each |
| 26 slow drags | 241, 235 | 7 each |

Corrections of the old build:

- Gliding: 30 undone, 4 kept.
- Touching: 15 undone, 2 kept.
- Idle: 0 undone, 2 kept.

Control: one flick inside the loaded messages skipped 0.

### Recorder change

The first recorder showed 13 skipped messages in 7 of 8 flick runs of the new build. They fell in a frame that the recorder sampled before the resize observer.
The recorder now samples after the frame. Both builds ran again.

Old build:

- Fast net: 281, 84, and 282 skipped. One more drag run was cut off by a time limit.
- Medium net: 121, 121, and 144 skipped. The first of these started at 385, not at the bottom.
- Slow net: 120 and 120 skipped.
- One drag run: 243 skipped.
- The row moved by thousands of px.

New build:

- 0 skipped in flicks: 3 fast, 3 medium, and 2 slow.
- 0 skipped in 1 drag run of the second recorder, and in 2 drag runs of the first recorder. A second drag run of the second recorder was cut off.
- One page for each gesture sequence in flicks, and 2 for the drags.
- The row moves 0.3 px when a page joins. The worst frame moved 0.5 px.

### Other checks

- To the top of the channel (46 flicks with pauses, fast and slow net): all 400 messages came in order. There was no duplicate, and 0 skipped. It took 7 pages. The cap "beginning of channel" showed.
  The worst row move was 22 px and 24 px in a frame. The finger moves during these frames, so a part of it is the scroll.
- Six live messages with pictures while pages wait (2 runs): none lost, in order, 0 skipped. The first try of the live test is void, because a leftover script took the command.
- Place after a kill, same row: offset 50.4 to 50.4, 53.4 to 53.9, and 14.7 to 15.2.
- Desktop Chromium, wheel from the newest message to message 1: all 400 on screen.
- Probes: `follow-bottom` 31 of 31, `reentry-landing` 5 of 5, `unread-landing` 3 of 3.
- The web suite passed with 2206 tests.

### Cost

A fast flick stops at the top of the loaded messages until the scroll rests.

### Device check (1 December 2026)

The owner ran the check on an iPhone 17 Pro, a Debug build, and the test server through a tunnel. The group had 400 messages.
The tunnel log shows that the phone loaded the bundle with 143-4b.

Passed by eye:

- Slow drags past message 350 and past message 300 had no jump.
- Message 1 was reachable, and the cap showed.
- A flick up and back down to message 400 passed.
- The finger stayed still for about 5 s near the top of the loaded messages. After the finger lifted, the feed showed the same row.

Place after the end of the app:

- The place was at about message 250. The app ended in the app switcher and opened again. The feed showed the same row.
- The server log shows the disconnect and one new page load. The feed height was 17038 px, which fits about 200 loaded messages.
- An earlier pass of this check does not count, because the log shows no page load.

The stop at the top of the loaded messages:

- The owner says that it is acceptable ("I guess it is ok").

Fast flicks:

- The first try stopped the feed near message 203, where 351 was expected. That try was not recorded, and the cause is undecided.
- The first recording is void. All 400 messages were already loaded (33599 px, constant), and no page joined.
- The valid recording starts at the bottom with about 200 loaded messages (17038 px). It has 16 swipes: 10, then 2, then 4. The counts come from the recorded touch phases.
- Three pages joined, at 14.53 s, 19.21 s, and 29.73 s. Each join came about 0.2 s after the native phase became idle (14.33 s, 19.04 s, and 29.53 s).
- 0 of 3 joins fell in a touch or a glide.
- The recording has 8 writes. All are `restoreKeep` in the phase idle, with 13256 px in total. None was taken back.
- The distance from the bottom was the same before and after each join, except 23 px in the two joins at offset 0. The loading line probably causes the 23 px. That is inferred and not measured.
- The samples show one frame at 495 px, one at 1344 px, and one 5 px off at the second growth. The corrective write has the same millisecond as the sample, and the recorder samples before the resize observer. The frame is likely not painted. That is not proven.
- The 143-3 device run had five joins, all in a glide, and 4 of 5 were taken back.
- The recording has offsets and not message numbers, so it gives no count of skipped messages. The claim that no row was skipped rests on the offsets.

### Not run

- A 120 Hz screen. The recorder sampled about 60 frames per second.
- An iPad and Safari.
- Pages of the thread panel.
- Pictures that load under a held finger.
- A real network. Only the tunnel was used.

`ScrollProbe` stays until the point 2C is settled.

## Decisions

- Slice 143-4a passed the device check on 30 November 2026. Slice 143-4b is approved (30 November 2026), built, and checked on the simulator. It passed its device check on 1 December 2026, with the limits in its slice record. The owner accepts the stop at the top of the loaded messages ("I guess it is ok").
- The rule for the Mac app comes later. `MacWebView` keeps its reload until then.

## Device checklist

The simulator checks above do not count. The device run of 143-3 is in its slice record. The owner passed the checks for the background call, for forgetting the place, and for the sideways turn of phase 145. Each item below is open unless it is marked.

- [x] 143-1: stop the page in the foreground. Passed by the owner on an iPhone 17 Pro, 30 November 2026. The page filled its memory until iOS ended it, so the method differs from a kill from the Debug build.
- [ ] 143-1: kill the WebContent process from the Debug build with the app in the background. Ten minutes of heavy use did not make iOS end the page on the device.
- [ ] 143-1: kill the page three times in 60 seconds. The server screen must show the message.
- [ ] 143-1: kill the page during a parked call.
- [ ] 143-1: kill the page in a dark and in a light theme. The cover has the color of the theme.
- [x] 143-2: read mid-feed, end the app, and open it, in a group and in a 1:1 chat. Passed by the owner on an iPhone 17 Pro, 30 November 2026. The place at the bottom (test 2C) is open and intermittent.
- [ ] 143-2: repeat with a push tap, also a tap that starts the app.
- [ ] 143-2: repeat with a new user.
- [ ] 143-2: repeat with a deleted channel.
- [x] 143-2: sign out, and then check that no place stays. Passed by the owner on an iPhone 17 Pro, 30 November 2026.
- [x] 143-3: scroll up fast through three pages, and compare with the simulator result. The device gave the same result (30 November 2026).
- [ ] 143-3: let images load above the reader.
- [ ] 143-3: receive a message at the bottom.
- [ ] 143-3: open the keyboard.
- [x] 143-4a: fling at the bottom of a group of 400 messages. The feed stays at the newest message. Passed by the owner on an iPhone 17 Pro, 30 November 2026, against the test server.
- [x] 143-4a: reopen the group and fling at the bottom while pictures load, three times. The feed ends at the bottom each time. Passed by the owner on an iPhone 17 Pro, 30 November 2026, against the test server.
- [x] 143-4a: receive a message under a finger held still. The message comes into view after the finger lifts. Passed by the owner on an iPhone 17 Pro, 30 November 2026, against the test server.
- [x] 143-4a: receive a message while the reader is a screen above the end. The reader does not move. Passed by the owner on an iPhone 17 Pro, 30 November 2026, against the test server.
- [ ] 143-4a: hold the finger still while pictures load. The feed must go to the bottom when the finger lifts.
- [x] 143-4a: scroll up a few lines slowly. The feed stays where you put it. Passed by the owner on an iPhone 17 Pro, 30 November 2026, against the test server.
- [x] 143-4a: end the app and reopen it three times at the bottom (test 2C). The newest message showed each time. Passed by the owner on an iPhone 17 Pro, 30 November 2026, against the test server.
- [ ] 143-4a: use the phone for a few days and watch the place at the bottom (test 2C).
- [x] 143-4b: fling up through the pages of a group of 400 messages with `chalkScroll.report()`, and compare the counts with 143-3. No message may be skipped. Passed on an iPhone 17 Pro, 1 December 2026, against the test server through a tunnel. The valid recording has three joins, none in a touch or a glide, and 8 writes, none taken back. In 143-3, 4 of 5 joins were taken back. The claim that no row was skipped rests on offsets, not on message numbers. The first fast-flick try stopped near message 203, was not recorded, and is undecided.
- [x] 143-4b: feel the stop at the top of the loaded messages in a fast fling. The older page must join when the scroll rests. Passed on an iPhone 17 Pro, 1 December 2026. The pages joined about 0.2 s after the native phase became idle. The owner says that the stop is acceptable ("I guess it is ok"). The recorder sampled about 60 frames per second, so 120 Hz did not run.
- [x] 143-4b: drag up slowly through several pages with a finger. Passed by eye on an iPhone 17 Pro, 1 December 2026: no jump past message 350 and past message 300. A finger held still for about 5 s near the top, and then lifted, kept the same row. The place at about message 250 survived the end of the app (same row, one new page load).
- [x] 143-4b: scroll to message 1 of the channel. The cap "beginning of channel" must show. Passed on an iPhone 17 Pro, 1 December 2026: message 1 was reachable and the cap showed.
