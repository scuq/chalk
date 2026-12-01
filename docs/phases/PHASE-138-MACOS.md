# Phase 138 — macos: a native app replaces the Electron build on macOS

A plan for a native macOS app, written in Swift, that wraps the chalk web page in a `WKWebView`.
It replaces the Electron build (phase 104) on macOS only.
The design is dated 16 November 2026, and the owner revised it on 29 and 30 November 2026.

**Status: in progress.** Slice 138-1 compiles on the Mac (Debug build of 29 November 2026). The stop conditions of its checklist passed on 1 December 2026 (items 1 to 5), and items 6 to 16 are open. Item 17 belongs to the rehearsal of slice 138-11a. Slices 138-2 to 138-11b are not started.
**Tag:** `#macos` → `tools/where.sh -g macos` (this file, `ios/chalkMac/`, and `ios/Shared/`).

Decisions from the owner (16 November 2026):

- Distribution is a notarized Developer ID build on GitHub Releases, with an updater written for this app. The app does not use Sparkle.
- The first version includes native notifications, a Dock badge, a menu bar unread mark, and native idle and lock detection. Push is not in the first version (see the decisions of 29 November 2026).
- The Electron build for macOS stays until the Swift app has parity. One last slice removes it.

Decisions from the owner (29 November 2026):

- Native push (138-8) moves to a second milestone, after the removal of Electron.
- The Electron updater that is already installed swaps the native app into place.

Decisions from the owner (30 November 2026):

- The floor of the native app is macOS 26. A Mac with an earlier macOS loses the desktop app.
- The swap loses the server pin and the local verification records. The owner accepts this loss.
- The Developer ID certificate comes from the paid account of the iOS app. It is not created yet.

---

## Problem

The macOS desktop app is an Electron shell (phase 104, [PHASE-104-DESKTOP.md](PHASE-104-DESKTOP.md)) of about 100 MB.
It is ad-hoc signed, so the first start needs a right-click.
It has no passkeys, no native push, and no Dock badge.
Phase 136 ([PHASE-136-IOS.md](PHASE-136-IOS.md)) built a Swift shell for iOS, and most of its logic is not specific to iOS.
This phase builds a Swift app for macOS from that code.
The goal is one short path: Electron leaves macOS first, and the remaining features follow.

Four facts set the limits of the phase:

- Electron stays for Windows and Linux. Linux has no system web view with WebRTC (phase 104 research).
- The app loads the page of the home server and bundles no part of chalk. Phases 104 and 136 rejected a bundled client.
- The development machine has no Swift toolchain. The Mac builds and tests the code, and the developer reaches it over SSH with ad-hoc signing. The owner is necessary only for the checklist and for Developer ID.
- A shell must work with the page of an older server. The app therefore adapts to the page, and the page needs no change in milestone A.

The phase number is 138. The index in `docs/phase-log.md` ended at 137, and no planned phase covers a native shell.

## Main risk

`docs/phases/PHASE-104-DESKTOP.md` rates a macOS `WKWebView`.
Calls work, and screen share works on macOS 14 and later.
The page has no `Notification`, no WebAuthn, and no `setSinkId`.
That table came from research, not from a measurement.
Every shell result on macOS stays research until the measurement of slice 138-1.
The measurement is the gate: slice 138-1 measures each item on the Mac before other code is written.
The other gaps get a slice or a recorded limit after the measurement.

Stop rule: if calls, audio while hidden, or screen share fail in 138-1 and have no public API path, the work stops. The owner then decides.

## Milestones

- Milestone A: Electron is gone from macOS. It holds every slice except 138-8, and it ends with the removal in 138-11b.
- Milestone B: after the removal. It holds 138-8 (push), mute (slice 141-3), and passkeys if a path exists.

Parity list for the removal of Electron:

- Window: memory of position, close to the menu bar, zoom, spell check, and call pop-out on a second display.
- System: idle and lock, banners with click, downloads, and external links.
- Screen share, with no system audio, as today.
- Server list, self-update, and rollback.

Electron has no push, no autostart, no global shortcut, and no deep link on macOS, so none of them is necessary for parity.

## Design

### Project layout

- Add a macOS app target, `chalkMac`, to `ios/chalk.xcodeproj`. The target is in `ios/chalk.xcodeproj/project.xcproj`. It was written by hand, because the project file is readable JSON.
- Move the platform-neutral Swift files from `ios/chalk/` to a new synchronized folder, `ios/Shared/`. Both app targets compile that folder.
- Put the macOS-only code in `ios/chalkMac/`.
- Set the deployment target of `chalkMac` to macOS 26.0. The project file holds 14.0 now, and slice 138-2 changes it. The iOS target keeps its floor.
- Build one universal binary (arm64 and x86_64), because macOS 26 also runs on some Intel Macs. A test on macOS 26 and a test on an Intel Mac are open. The Mac that the developer uses runs macOS 27.2.1 on arm64.

These files are in `ios/Shared/`:

- `AppModel.swift`
- `LinkRule.swift`
- `Origin.swift`
- `ServerAddress.swift`
- `ServerList.swift` (phase 141)
- `ServerScreen.swift`

The server list and the server screen compile on macOS.
`ShellBridge` exists on iOS in `ios/chalk/ShellBridge.swift`. It is not in the `chalkMac` target yet, and slice 138-2 only adds it to the target.
Slice 141-5 also changed `MacWebView.swift`: it adds `onRefused` and a check of the main-frame response.
Slice 138-2 also moves `PageRecovery.swift` (phase 143, no UIKit) to `ios/Shared/`. It replaces the endless reload in `MacWebView.swift`.
`pageStopped` is already in `ios/Shared/AppModel.swift` since slice 143-1, and slice 138-2 only wires the Mac to it. The endless reload also applies to child windows.

`PushContent.swift`, `PushCrypto.swift`, and `PushKeys.swift` are already in `ios/PushShared/`, since phase 136-4d.
`PushOpenRouter` and `PushBridge` stay in `ios/chalk/PushRegistrar.swift` until slice 138-8 needs them.
`PhoneCallTracker.swift` stays in the iOS target, and `ShellMark` gets a macOS sibling.
The tests in `ios/chalkTests/` that use only Foundation and CryptoKit run for both platforms.

Slice 138-1 moved a smaller set (see "Result of 138-1").

Rejected:

- Mac Catalyst and the iPad app on Mac. Neither gives a menu bar item, and both keep UIKit windowing.
- A separate `macos/` project. Two projects cannot share a synchronized folder without path references outside the project.
- A rename of `ios/` to `apple/`. The rename changes every path in phase 136 for no function.

### Bridge to the page

The page does not change in milestone A.
The app defines the browser APIs that the page already uses, or it uses a name that the page already knows.

| Bridge | Direction | Contract | Slice |
| --- | --- | --- | --- |
| Shell mark and idle | both | `window.chalkDesktop = {shell: "chalk-macos/<version>", platform: "darwin", idle: {get, subscribe}}`, the shape in `desktop/src/preload.ts`. `web/src/presence/desktop-idle.ts` detects it. | 138-4 |
| Server screen | page to app, reply | handler `chalkShell`, `{op: "switchServer"}`, as in [PHASE-141-SERVERS.md](PHASE-141-SERVERS.md). The handler is `ShellBridge`. | 138-2 |
| Banners | page to app | A `window.Notification` shim. | 138-5 |
| Badge | page to app | A `navigator.setAppBadge` shim. | 138-6 |
| Push | page to app, reply | handler `chalkPush`, the phase 136 contract in `web/src/notify/ios-push.ts`. | 138-8 |

Rules for the bridge:

- Each handler answers only the main frame of the home server origin, as `PushBridge` does.
- The app registers no handler `chalkCalls` and no handler `chalkCallView`. A handler name is a contract with old pages, and phase 140-9d renamed `chalkCall` to `chalkCalls`. Calls stay in the web engine.
- The `chalkPush` bridge and the availability text in `web/src/notify/push.ts` and `PushSettings.tsx` belong to slice 138-8.

The shims are a design. Nobody measured them.
A document-start user script installs a shim only where the page lacks the API.
The page uses only `permission`, `requestPermission`, the constructor, `onclick`, and `close` of `Notification`.
Of the options of the constructor, the page uses only `title`, `body`, `tag`, and `silent`.
The permission value must be available synchronously, so the app injects it into the script at document start.
In milestone A, `web/src/notify/push.ts` still sees no `PushManager`, so the push settings stay unavailable.
The shims replace the handlers `chalkNotify` and `chalkBadge` of the first design.

A document-start user script also defines `window.chalkDesktop` and forwards `idle.get` and `idle.subscribe` to a `chalkIdle` handler.

### Native parts

- Idle and lock: `CGEventSource.secondsSinceLastEventType` for idle time, the `com.apple.screenIsLocked` and `com.apple.screenIsUnlocked` distributed notifications, and the `NSWorkspace` sleep, wake, and session notifications. The values match `desktop/src/idle.ts`: a 15 s poll and a `locked` flag that the app derives on each read.
- Menu bar item: `NSStatusItem` with Open, Switch server, Check for updates, and Quit. A close of the window hides it, as `closeToTray` does in the Electron app.
- Server picker: `ServerScreen.swift` with `#if os(iOS)` guards on the three iOS-only modifiers. The list is `ios/Shared/ServerList.swift`, and it gives the macOS app the remembered server list that `desktop/src/config.ts` has. Slice 138-2 adds the `chalkShell` handler. Slice 141-3 keeps only mute on macOS.
- Web view host: an `NSViewRepresentable` with the navigation rules of `ChalkWebView.swift`. Camera, microphone, and screen capture go only to the home server origin. `MacWebView` has no own permission rule for screen capture, so checklist item 5 records its behavior.
- Child windows: one `NSWindow` for each page pop-up, with the same navigation lock. The call pop-out of slices 104-6 and 104-7 uses this.
- Downloads: `WKDownloadDelegate` writes to the Downloads folder.
- Server address: https only. A debug build also accepts plain http to loopback.
- Page recovery: `PageRecovery` and `pageStopped`. `pageStopped` exists since slice 143-1, and slice 138-2 wires the Mac to it.

Native calls on macOS stay in reserve.
The iOS app has native calls because iOS suspends the page. macOS has no equal app suspension, but the throttling of a web view is unmeasured.
Checklist item 4 decides.
If the web calls fail the measurement, the macOS app can use the call engine of phase 140.
That engine has the engine rules, the call grid, and WebRTC 157.0.0 with a universal macOS slice of 29 MB.

### Signing, release, and update

- The app has the hardened runtime and no App Sandbox. An app in the sandbox cannot replace its own bundle.
- The release job signs with a Developer ID certificate, notarizes with `notarytool`, and staples the ticket.
- The job builds one universal app and zips it two times, as `chalk-desktop-<version>-macos-arm64.zip` and `chalk-desktop-<version>-macos-x64.zip`. Each archive holds `chalk.app`. The names match the `chalk-desktop-*` glob, so `SHA256SUMS.desktop` and its Ed25519 signature cover them with no change to the signing steps.
- The Electron updater on the Mac reads these names. It needs `chalk.app/Contents/MacOS/chalk` in the zip (`desktop/src/selfupdate/updater.ts`). The target has no `EXECUTABLE_NAME` setting now, so the executable is `chalkMac`. Slice 138-2 sets `EXECUTABLE_NAME` to `chalk`, because a rename of the executable after signing breaks the signature. The built product is `chalkMac.app`, and the job renames the bundle at packaging.
- The job takes the version from the tag, on the `xcodebuild` command line. The owner does not set it by hand. `MARKETING_VERSION` 0.12.5 in the project only marks local builds, and `tools/ios-version.sh` stays as it is.
- The app takes the tag as its version, as the desktop build does (see [PHASE-144-VERSIONING.md](PHASE-144-VERSIONING.md)).
- `tools/desktop-changed.sh` must also compare `ios/chalkMac/` and `ios/Shared/`, and slice 138-9 changes it. It does not compare the project file, because each iOS upload changes that file. A settings-only change uses `force_desktop`. A Mac-only change then also gives Windows and Linux an update, and the owner accepts that cost.
- Until 138-11a, the native job keeps its archives as a workflow artifact and adds nothing to the release. The archive names equal the Electron names, so an earlier upload starts the swap too soon.
- The latest mark also needs success of the native job (from 138-11a). If the job fails, the mark is missing and no app updates.
- The updater is a Swift port of phase 105. It reads the same release, the same signed table, and the same pinned key as `desktop/src/selfupdate/key.ts`. It keeps the disk layout of phase 105: `chalk.app.next`, `.chalk-next`, and `chalk.app.old`.
- Before the swap, the updater also checks that the new bundle has a valid code signature from the same team. `PHASE-105-SELFUPDATE.md` names this requirement for a notarized app.
- Slice 138-10 adds a test in `desktop/` that reads both key constants and fails when they differ. The test does not exist now.
- `client-min.json` (slice 144-2, planned) gets a `chalk-macos` row.

Developer ID certificate:

- The certificate comes from the paid account of the iOS app. It is not created yet.
- The Developer ID Application certificate is new, because the Apple Development and distribution certificates of iOS cannot sign this app. The Account Holder creates it one time (check on the Apple site before 138-9).
- The owner exports the certificate as a `.p12` file and stores it as a release secret. The key must have a backup, because Apple limits the number of these certificates (check on the Apple site before 138-9).
- `notarytool` uses an App Store Connect API key of the same team. The owner stores it as a release secret. No Apple secret exists in the workflows now.
- The team and the identifier `at.73c.chalk` stay the same, so the same App ID can serve slice 138-8.

Rejected:

- The archive name `-macos-native.zip`. The installed Electron updater does not look for it, so the swap needs the names of the Electron archives.

### Push (milestone B)

- Push needs `com.apple.developer.aps-environment` in a Developer ID profile. `CHALK_APNS_ENV` is one value for each server, so a Debug build of the Mac app does not register on a production server.
- The first try uses the iOS bundle identifier, `at.73c.chalk`, for the macOS app. One `CHALK_APNS_TOPIC` then serves both, and chalkd needs no change.
- If Apple does not issue a Developer ID profile with push for that identifier, chalkd gets a list of topics. That is a server slice, and it needs approval first.
- A notification service extension decrypts a push while the app is closed. It uses `PushCrypto` and `PushContent` from `ios/PushShared/`. The `chalkPush` extension of 136-4d has the same extension, app group, and keychain access group, so both platforms share one design.
- A Mac in the menu bar stays connected, and chalkd pushes only to users with no device online. This affects the phone too, as Electron does today.
- A push and a page banner can both fire for one message. Slice 138-8 reads the fan-out rule in `internal/server/push_dispatch.go` first, then picks one source.
- The macOS app reuses `PushBridge`, `PushOpenRouter`, and `ios/PushShared/` in this slice only.

## Slices

The paid Apple Developer account is active, and phase 136-5b uploaded the first TestFlight build with it (see PHASE-136-IOS.md).
No account blocks any slice, but the Developer ID certificate must exist before slice 138-9.

Milestone A: Electron is gone from macOS.

| Order | Slice | Content | Status |
| --- | --- | --- | --- |
| 1 | 138-1 | Measurement. Create the target and `ios/Shared/`. Load the home server in a bare window. Run the checklist below on the Mac. Create the phase doc, the tags line, and the index row. | compiles on the Mac (Debug build of 29 November 2026). Stop conditions passed on 1 December 2026, items 6 to 16 open |
| 2 | 138-2 | Shell parity. It adds `PageRecovery`, wires the Mac to `pageStopped` (already in `AppModel.swift`, also for child windows), and adds the `chalkShell` handler (`ShellBridge` joins the target). It sets `EXECUTABLE_NAME` to `chalk`. It adds window position memory, zoom, the edit menu, and spell check. It adds the app icon, plain http to loopback in a debug build, and the first macOS test target. It sets the deployment target to 26.0. The mute part stays in slice 141-3. | not started |
| 3 | 138-7 | Gaps from 138-1. Each failed item gets a native path or a recorded limit that the owner accepts. Candidates: print of the phrase (`window.print`), output device, and screen share. | not started |
| 4 | 138-3 | Menu bar item and hide on close. A call continues while the window is hidden. | not started |
| 5 | 138-4 | Idle and lock detection through `window.chalkDesktop`, with the shell mark `chalk-macos/<version>`. | not started |
| 6 | 138-5 | Notification Center banners while the app runs, through the `Notification` shim. A click opens the channel. The shim is active only where the page has no `Notification`. | not started |
| 7 | 138-6 | Dock badge through the `setAppBadge` shim, and the menu bar unread mark. | not started |
| 8 | 138-9 | Developer ID signature, notarization, the `release.yml` job, the change to `tools/desktop-changed.sh`, and a macOS test step in `ci.yml`. The job publishes nothing before 138-11a. | not started |
| 9 | 138-10 | Self-update and rollback in Swift, and the key equality test. | not started |
| 10 | 138-11a | The parity review, the README download text, and the first native release, under the names of the Electron archives. | not started |
| 11 | 138-11b | Removal of the darwin code in `desktop/`, one release later. | not started |

Milestone B: after the removal.

| Slice | Content | Status |
| --- | --- | --- |
| 138-8 | Native push: token registration for macOS, the entitlement, the extension, and the availability text in the page. | not started |

Mute on macOS is slice 141-3. Passkeys stay a known limit unless the measurement finds a path.

Commit messages are `phase 138-<slice>: <summary>`. The owner commits.

### Slice 138-11 in detail

Slice 138-11a is the first native release. The migration design applies to it.

- The parity review with the owner is before the tag.
- Remove the macOS row (`arm64 x64`) from the `desktop` matrix in `.github/workflows/release.yml`, with the ad-hoc signing and zip steps. The native job then uploads its archives under the same names (see "Signing, release, and update").
- The app keeps `chalk.app.old` while it is the Electron app (`org.chalk.desktop`), until a sign-in on a server works in the native app. A menu command returns to the Electron app. It first writes `skippedVersion` into the Electron `desktop.json`, so that Electron does not offer the same version again.
- First start imports the servers from `~/Library/Application Support/chalk-desktop/desktop.json`. The app removes nothing in that folder.
- The new profile loses the session, the local verification records, the server pin, and the device settings. The pin and the verification records are security state, so the release text and the threat model must say it. The first contact with the server pins it again. The owner accepted this loss on 30 November 2026.
- macOS asks again for microphone, camera, screen recording, and notifications, because the bundle identifier changes.
- After the swap, the user signs in again. The encryption phrase is not always necessary. After a login with password and TOTP, the page unlocks the identity from the stored wrap (`web/src/auth/seed-unlock.ts`). The phrase is necessary after a passkey login, if the server holds no password wrap, or if the unlock fails.
- Below macOS 26, the old updater does not check the macOS version. It swaps, and the new app does not start. This includes macOS 14 and 15, where Electron runs today. The user must rename `chalk.app.old` to `chalk.app`. The release text must say this before the tag is pushed. No earlier release can guard it safely, because a Mac can skip that release.
- If `/Applications` is not writable, the old updater installs into its data folder. Two apps then exist. Checklist item 17 covers this case.
- A rehearsal of the swap runs on the Mac against a local feed with a throwaway key, before the tag.

Slice 138-11b removes the darwin code, one release after 138-11a.
Until then, the Electron build for macOS can return if the native release fails.
Remove the darwin branches in `desktop/src/selfupdate/updater.ts`, `desktop/src/selfupdate/apply.ts`, `desktop/src/main.ts`, `desktop/src/screenshare.ts`, and `desktop/package.mjs`, with their tests.

Rejected for the migration:

- A notice in the page that tells the user to download the native app. The owner selected the swap, which moves the app without a manual download.
- A release page only, where the user finds and installs the app by hand. The owner selected the swap.

## Result of 138-1

The code was written on a machine with no Swift toolchain.
It compiles on the Mac (Debug build of 29 November 2026). The build proves compilation only.
The owner ran items 1 to 5 of the checklist on 1 December 2026, and the stop conditions passed (see "Results of 1 December 2026").
When the Mac finds a defect, the same slice corrects it before the commit proposal.
Items 6 to 16 of the checklist are open.

### What changed in code

- Moved from `ios/chalk/` to the new folder `ios/Shared/`: `LinkRule.swift`, `ServerAddress.swift`, `AppModel.swift`, and `ServerScreen.swift`.
- New `ios/Shared/Origin.swift` holds `originString`, moved out of `ios/chalk/PushRegistrar.swift`.
- `ios/Shared/AppModel.swift` has a new `chooseServer()`.
- `ios/Shared/ServerScreen.swift` has `#if os(iOS)` and `#if os(macOS)` guards.
- New `ios/chalkMac/chalkMacApp.swift`: the app, one window, and a **Switch Server…** menu command on Command-Shift-S.
- New `ios/chalkMac/MacWebView.swift`: the web view host.
  - Navigation rules.
  - Downloads to the Downloads folder.
  - Camera and microphone only for the https server origin.
  - A file open panel.
  - Child windows.
- New `ios/chalkMac/chalkMac.entitlements`: hardened runtime entitlements for audio input and camera.
- `ios/chalk.xcodeproj/project.xcproj`: one line so that the iOS target compiles `ios/Shared/`, and the new `chalkMac` target (see "The `chalkMac` target").

### Differences from the design

- `PushContent.swift`, `PushCrypto.swift`, and `PushKeys.swift` are in `ios/PushShared/`, not in `ios/chalk/`. Phase 136-4d moved them. `PushOpenRouter` and `PushBridge` stay in `ios/chalk/PushRegistrar.swift`. The macOS app first uses them in slice 138-8.
- The product name is `chalkMac`, so the bundle is `chalkMac.app`, not `chalk.app`. The project file names a target product by its path in the Products group, and `chalk.app` is already the iOS product. Two products with one path would collide. The display name is `chalk`, but the app menu has the name `chalkMac`. Slice 138-9 gives the archive `chalk.app`.
- The target has no asset catalog and no app icon yet. The app has the generic icon in the measurement build. The icon arrives in slice 138-2.
- There is no macOS test target yet. It arrives in 138-2 with the first macOS logic that has tests.
  For 138-1 the Mac check is to build the `chalkMac` scheme, and to run `xcodebuild test` for the `chalk` scheme. The second run proves that the file move did not break the iOS app.
- 138-1 does not define `window.chalkDesktop`. That arrives in 138-4.
- The web view uses only public WebKit API.
  If screen share fails in the measurement, a private WebKit preference is one possible path. That decision belongs to slice 138-7.
- The deployment target is macOS 14.0 in the project file. The native floor is macOS 26, and slice 138-2 changes the setting.

### The `chalkMac` target

The target has these settings:

- Folders: `Shared` (members `chalk` and `chalkMac`) and `chalkMac` (member `chalkMac`).
- SDK: `macosx`. Deployment target: macOS 14.0 (slice 138-2 sets 26.0).
- Hardened runtime: on. App Sandbox: off (`ENABLE_APP_SANDBOX` is `NO`).
- Entitlements: `chalkMac/chalkMac.entitlements`.
- Executable: `chalkMac`, because the target has no `EXECUTABLE_NAME` setting. Slice 138-2 sets it to `chalk`.
- Bundle identifier: `at.73c.chalk`. `MARKETING_VERSION`: 0.12.5. Display name: `chalk`.
- Generated Info.plist with the microphone and camera usage strings of `ios/Info.plist`.
- Default isolation: MainActor, as in the iOS target.

### Steps for the owner on the Mac

1. Open `ios/chalk.xcodeproj`. Let Xcode create the `chalkMac` scheme, because no shared scheme exists.
2. Build and run the `chalkMac` scheme. Select the `chalkMac` scheme in the toolbar. Selecting the target is not enough.
3. Run `xcodebuild test` for the `chalk` scheme.
4. Run the checklist below, and write each result into this file.

If Xcode rejects or rewrites the hand-written target, the owner reports what Xcode changed.

### Checklist for 138-1

The owner runs these on the Mac and this file records each result.
Record the macOS version with the results.

| # | Check | Result |
| --- | --- | --- |
| 1 | Sign in with password and TOTP, then send and receive a message. | Good (1 December 2026). |
| 2 | Quit and start the app again. The session and the IndexedDB identity are still present. | Good (1 December 2026). |
| 3 | Join a call with microphone and camera, with a second participant in a browser. | Ok (1 December 2026). |
| 4 | Hide, minimize, and cover the window during the call for five minutes. The audio continues in both directions. | Works (1 December 2026). Not stated: the exact durations. A debugger was attached. |
| 5 | Share the screen. Record which picker appears and the macOS version. | Works: share, stop, and share again (1 December 2026). Not stated: which picker appeared. |
| 6 | Select a different output device in the call settings (`setSinkId`). | |
| 7 | Register and use a passkey. | |
| 8 | Read `typeof Notification` and `navigator.serviceWorker` in the page. | |
| 9 | Download an attachment and print the recovery phrase page. | |
| 10 | Open the call pop-out window. | |
| 11 | Check that call audio starts without a click in the page (audio autoplay in a call). | |
| 12 | Open the call pop-out window on a second display. | |
| 13 | Hide the window for more than 10 minutes, and receive a message. Record the state of the page when the window returns. | |
| 14 | Put the Mac to sleep, wake it, and check that the page reconnects. | |
| 15 | Call `window.print` in the page. Record the result. | |
| 16 | Call `navigator.setAppBadge` in the page. Record the result. | |
| 17 | Swap the app with the Electron updater while `/Applications` is not writable. Record where the app installs. This check belongs to the rehearsal of slice 138-11a. | |

Item 4 decides if slice 138-3 needs a native measure against web view throttling. It also decides if the native calls in reserve are necessary.
Item 5 also records the behavior of `MacWebView`, which has no own permission rule for screen capture.
Item 7 is expected to fail, because Apple ties passkeys in an app to domains listed at build time.
The result is recorded, and passkeys stay a known limit unless the measurement finds a path.
Items 15 and 16 test the `window.print` gap and the `setAppBadge` shim of slice 138-6.

### Results of 1 December 2026

The owner ran the checklist on a Mac with macOS 27.2.1 (26B131), arm64.
The run was from Xcode, Debug configuration, scheme `chalkMac`, source tree of commit 3417447.
The deployment target was still 14.0, and the server was the ngrok test server.

Checked over SSH on the running build:

- The Apple Development signature is valid.
- The hardened runtime is on.
- The entitlements are audio input, camera, and `get-task-allow`.
- A debugger was attached.
- The Mac needed no registration ("Provisioning Profile: None Required").

The owner answered "works" for item 4 with no details.
The instructions asked for hide, minimize, and cover for five minutes each, and for one covered repeat from Finder without the debugger.
The owner did not state if the Finder repeat ran, the exact durations, or which screen picker appeared.
This file does not claim them.

Result for item 4: with the debugger caveat, no native throttling measure and no native call engine is necessary.
The stop rule is not triggered.
Items 6 to 16 are open.

The developer built an ad-hoc build of HEAD with deployment target 26.0 for arm64 and x86_64. It compiled. It was unsigned, and nobody started it.

Finding: the owner saved a wrong https address, a site that is not chalk, and the app loaded it.
The owner left the page with **Switch Server…** on the Mac.
A trace of the code shows that on iOS no exit exists on such a page.
The trace also shows that a single saved server opens again at each start.
Nobody ran this on an iOS device.
Slice 141-5 (probe before save) is built for iOS and for the Mac code, and the owner approved it on 1 December 2026. See [PHASE-141-SERVERS.md](PHASE-141-SERVERS.md). Nobody ran the Mac app with it.

## Paperwork

- `docs/phases/PHASE-138-MACOS.md`: this file. It stays current as slices land.
- `docs/phase-log.md`: an index row for 138, marked in progress.
- `docs/tags.md`: the `#macos` line. Append 138 to `#presence`, `#push`, and `#selfupdate` as those slices land.
- `docs/threat-model.md`: a section for the macOS shell beside the iOS section. It also records the loss of the server pin and the verification records in the swap. Slice 138-10 changes the update channel section.
- `docs/open-items.md`: a 138 entry, and changes to the phase 104 entry in 138-11a.
- `docs/phases/PHASE-144-VERSIONING.md`: a macOS row, and the change that 138-9 makes to `tools/desktop-changed.sh`.
- `CHANGELOG.md`: the first bullet lands in 138-11a, when a user can download the app.
- `README.md` and `docs/browser-support.md`: the desktop app sections, in 138-11a.
- `PHASE-104-DESKTOP.md` and `PHASE-105-SELFUPDATE.md`: corrected in 138-11a and 138-11b, so that no plan contradicts the code.

## Verification

For each slice:

1. On the development machine, run the full chain: `go build ./... && go vet ./...`, `gofmt -l .`, `go test ./...`, and in `web/` `npx tsc --noEmit`, `node test.mjs`, `node build.mjs`. In `desktop/`, run `npm test` when the slice changes that directory.
2. Page-side changes get tests in the existing files: `web/src/presence/desktop-idle.test.ts`, `web/src/notify/ios-push.test.ts`, `web/src/notify/push.test.ts`, and a test for each shim.
3. On the Mac, run `xcodebuild test` for the `chalkMac` scheme (from 138-2) and for the `chalk` scheme. The second run proves that the file move did not break the iOS app.
4. The owner runs the manual checklist of the slice in the built app, and this file records the result.
5. For 138-9, a workflow run must produce the notarized archives. For 138-10, one real update must run on the Mac against a local feed.
6. For 138-11a, the rehearsal of the swap runs on the Mac before the tag (see "Slice 138-11 in detail").
