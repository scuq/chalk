# Phase 143 — iosplace: the iOS shell keeps your place and the feed scrolls without jumps

A plan to keep the place of the reader after the iOS page restarts.
The plan also measures the jumps of the chat feed on a phone, and then reduces them.
The design was written on 29 November 2026.

**Status: planned, not started.** No code exists. The files that this plan names as new (`ios/chalk/PageRecovery.swift`, `web/src/chat/place.ts`) do not exist yet.
**Tag:** `#ios` → `tools/where.sh -g ios`. A tag line for this phase comes with the first slice.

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

The working tree holds uncommitted 140-4 work in `ChalkWebView.swift`, `ContentView.swift`, and the call files.
Phase 143 starts after that work is committed, because 143-1 changes `ChalkWebView.swift`.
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

- Add `ios/chalk/PageRecovery.swift`, a pure struct with no WebKit import. It returns `reloadNow`, `waitForForeground`, or `giveUp`.
- In the background, the app waits and reloads once when the scene is active again.
- After three terminations in 60 seconds, `giveUp` calls `onFailure`, which shows the server screen. The text says that the page stopped repeatedly.
- Show a plain cover in the system background color from the termination until `didFinish`.
  Do not use a snapshot of the page, because a snapshot holds message text.
- If the reload fails, hide the cover. Keep the existing `callEngine?.stop()` and `callScreen?.reset()` calls at the termination.
- Set `scrollView.bounces = false` on the main web view. The document does not scroll on a phone (135-4).
- Add `ios/chalkTests/PageRecoveryTests.swift`.

Files: `ios/chalk/ChalkWebView.swift:100-115, 165-190`, `ios/chalk/ContentView.swift`.

### 143-2: the page keeps your place

- Add `web/src/chat/place.ts` and `place.test.ts`. A place holds user ID, channel ID, row seq, offset, at-bottom flag, and time.
  The functions parse, save, expire after 24 hours, and reject a bad shape or another user.
- `MessageList` reports the place from `keepRef` and `pinnedRef`. It already computes both on scroll (`MessageList.tsx:799-810`).
  It writes at most once per second, and again on `pagehide` and on `visibilitychange` to hidden.
- Clear the place when the reader opens the conversation list, parks, or signs out. Find the sign-out path with `codefinder` first.
- On the first `channels_loaded` of a page load, restore the channel and set `zuckerScreen` to `chat`.
  Restore only on the phone layout, and only if the channel still exists and is not a voice channel.
- The restore uses its own reducer action. It freezes the unread window like `set_active_channel` (`reducer.ts:676-700`).
  It keeps `activeChannelAutoPicked` true, so a restore never joins a call.
- A push or reminder target wins: no restore while `pendingOpenRef` holds a target, and a later `chalk-ios-open` replaces the restored place.
- Extend `LandingTarget` with `place`. It must go through `landingTarget`, `landingHoldNeeded`, `anchorGap`, and `scrollToAnchor`.
  At the bottom, the normal landing applies. Otherwise the saved row and offset win over the divider.
- If the row is not loaded, request older pages with the existing `LANDING_PAGE_LIMIT` of four. Past the limit, use the normal landing.
- A place applies once. The first touch ends it through the existing `release` handler.

Files: `web/src/components/MessageList.tsx:235-367, 604-661, 792-1022`, `web/src/chat/history-paging.ts`, `web/src/components/App.tsx`, `web/src/notify/ios-push.ts`, `web/src/state/reducer.ts`, `web/src/state/types.ts`.

### 143-3: measure the scroll (gate)

- Add a Debug-only recorder in the page. It logs each `scrollTop` write with its source (prepend, keep, anchor, smooth), the touch phase, and the distance.
- Add a Debug-only Swift sensor. It finds the inner `UIScrollView` below `webView.scrollView` by public type and logs `isTracking` and `isDecelerating`.
  It only reads. It uses no private class name.
- The user runs four cases on the phone:
  - Scroll up fast through three pages.
  - Let images load above the reader.
  - Receive a message at the bottom.
  - Open the keyboard.
- Write the result to this document. Delete both recorders at the end of 143-4.

### 143-4: change what 143-3 shows

This is the planned change, if the hypothesis holds:

- Add a pure `scrollPhase` rule to `history-paging.ts`: touching, gliding, or idle, from touch events and `scrollend`. If `scrollend` does not exist, use 120 ms without a scroll event.
- Outside the landing phase, hold the keep correction while the phase is not idle, and apply one correction at idle.
- Do not delay the prepend correction. A delay shows the wrong rows. Request older pages earlier instead, with an `IntersectionObserver` root margin of two screens.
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
| 143-1 | Recovery in Swift: `PageRecovery`, a plain cover during a reload, `bounces = false`. | not started |
| 143-2 | The page keeps your place: `place.ts`, the restore action, and the `place` landing target. | not started |
| 143-3 | Measure the scroll with a Debug-only recorder and a Debug-only Swift sensor. This slice is a gate. | not started |
| 143-4 | Change what 143-3 shows: `scrollPhase`, a held keep correction, an earlier page request, and an instant follow. | not started. It waits for the result of 143-3. |

## Paperwork

All text goes through scraibe.

The index row in `docs/phase-log.md`, the line in `docs/tags.md`, and the entry in `docs/open-items.md` are not written yet.
They come with the first slice.

Per slice:

- `docs/phases/PHASE-143-IOSPLACE.md`: the status of the slice and the device checklist.
- `docs/phase-log.md`: 143-1 adds the row, as in progress.
- `docs/tags.md`: the paths of the new files.
- `docs/threat-model.md`: one line in 143-2 for the channel ID and row seq in `localStorage`.
- `docs/open-items.md`: the open slices and device checks.
- `CHANGELOG.md`: one entry each for 143-1, 143-2, and 143-4, in the group `Fixed`.

## Verification

Each slice runs the full chain: `go build`, `go vet`, `gofmt -l .`, `go test ./...`, then in `web/` `npx tsc --noEmit`, `node test.mjs`, and `node build.mjs`.
A Swift slice also syncs to the Mac build host and runs `xcodebuild test`.

- 143-1: unit tests. On the phone, kill the WebContent process from the Debug build with the app in the foreground and in the background.
- 143-2: unit tests for the place, the reducer action, and `landingTarget`. Run the existing `unread-landing.mjs` and `reentry-landing.mjs` probes for regression.
  Then use the phone: read mid-feed, end the app, and open it. Repeat with a push tap, a new user, and a deleted channel.
- 143-3 and 143-4: the same four phone cases before and after, with the counts in this document. The probes run Chromium and cannot prove WebKit.
- State each device check that did not run as open.

## Device checklist

No device check has run. Each item is open.

- [ ] 143-1: kill the WebContent process from the Debug build with the app in the foreground.
- [ ] 143-1: kill the WebContent process from the Debug build with the app in the background.
- [ ] 143-2: read mid-feed, end the app, and open it.
- [ ] 143-2: repeat with a push tap.
- [ ] 143-2: repeat with a new user.
- [ ] 143-2: repeat with a deleted channel.
- [ ] 143-3: scroll up fast through three pages.
- [ ] 143-3: let images load above the reader.
- [ ] 143-3: receive a message at the bottom.
- [ ] 143-3: open the keyboard.
- [ ] 143-4: the same four cases after the change, with counts to compare with 143-3.
