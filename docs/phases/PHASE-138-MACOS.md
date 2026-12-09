# Phase 138 — macos: a native app replaces the Electron build on macOS

A plan for a native macOS app, written in Swift, that wraps the chalk web page in a `WKWebView`.
It replaces the Electron build (phase 104) on macOS only.
The design is dated 16 November 2026, and the owner revised it on 29 and 30 November 2026.

**Status: in progress. Slice 138-11a is built and ships with the next release.** Slice 138-1 compiles on the Mac (Debug build of 29 November 2026). The stop conditions of its checklist passed on 1 December 2026 (items 1 to 5). A driver run on 1 December 2026 measured most of items 6 to 16 (see "Driver run of 1 December 2026"). Item 14 is open, and so are the picker of item 5 and the signed build. Item 17 belongs to the rehearsal of slice 138-11a. Slice 138-2a is built. The owner checked it in the running app on 2 December 2026, except the recovery of a child window (see "Slice 138-2a"). Slice 138-2b is built and checked in the running app, except print (see "Slice 138-2b"). Slice 138-7 is recorded, with no code (see "Slice 138-7"). Slice 138-3 is built and checked in the running app (see "Slice 138-3"). Slice 138-4 is split. Slice 138-4a is built and checked in the running app (see "Slice 138-4a"). Slice 138-4b is built. The owner checked the Settings passkey section in the running app, and not the other screens or the iOS app (see "Slice 138-4b"). Item 14 and print in the running app stay open. Slice 138-5 is built, and the owner checked it in the running app on 3 December 2026. The banner shows a generic icon, and that is open (see "Slice 138-5"). Slice 138-6 is built, and the owner checked it in the running app on 3 December 2026. Not checked: the privacy screen, and a badge without a number (see "Slice 138-6"). Slice 138-9 is split. Slice 138-9a is built and checked on the Mac build host on 3 December 2026, and no run on GitHub exists yet (see "Slice 138-9a"). Slice 138-9b is built. The owner ran its command lines on the Mac on 3 December 2026, and Apple accepted the notarization. No run on GitHub exists yet (see "Slice 138-9b"). Slice 138-10 is split. Slice 138-10a is built, with tests and no menu (see "Slice 138-10a"). Slice 138-10b is built, and the owner checked a real update, a rollback, and the keychain on the Mac on 3 December 2026. Not checked: an update from a GitHub release, the download offer for a folder without write access, and the daily timer (see "Slice 138-10b"). Slice 138-11a is built, and the rehearsal on the Mac ran on 3 December 2026 (see "Slice 138-11a"). Checks stay open until the release. They are the first GitHub run of `native-macos` with signing and notarization, a real update of the native app from a release, and the cases that the rehearsal did not cover (item 17 and the server import on empty settings). Slices 138-8 and 138-11b are not started. Slice 138-12 was tried on 9 December 2026 and stopped, with no code (see "Tried: 138-12 compact title bar (stopped)").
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

- Electron stays for Linux. Linux has no system web view with WebRTC (phase 104 research). Phase 151 replaces Electron on Windows (see [PHASE-151-WINDOWS.md](PHASE-151-WINDOWS.md)).
- The app loads the page of the home server and bundles no part of chalk. Phases 104 and 136 rejected a bundled client.
- The development machine has no Swift toolchain. The Mac builds and tests the code, and the developer reaches it over SSH with ad-hoc signing. The owner is necessary only for the checklist and for Developer ID.
- A shell must work with the page of an older server. The app therefore adapts to the page, and the page needs no change in milestone A.

The phase number is 138. The index in `docs/phase-log.md` ended at 137, and no planned phase covers a native shell.

## Main risk

`docs/phases/PHASE-104-DESKTOP.md` rates a macOS `WKWebView`.
Calls work, and screen share works on macOS 14 and later.
The research table said that the page has no `Notification`, no WebAuthn, and no `setSinkId`.
The table came from research, not from a measurement.
The measurement of 138-1 found `PublicKeyCredential` and `setSinkId` (items 6 and 7).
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
- Set the deployment target of `chalkMac` to macOS 26.0. Slice 138-2a changed the setting from 14.0 to 26.0. The iOS target keeps its floor.
- Build one universal binary (arm64 and x86_64), because macOS 26 also runs on some Intel Macs. A test on macOS 26 and a test on an Intel Mac are open. The Mac that the developer uses runs macOS 27.2.1 on arm64.

These files are in `ios/Shared/`:

- `AppModel.swift`
- `LinkRule.swift`
- `Origin.swift`
- `ServerAddress.swift`
- `ServerList.swift` (phase 141)
- `ServerScreen.swift`

The server list and the server screen compile on macOS.
`ShellBridge` is in `ios/Shared/ShellBridge.swift`, and the `chalkMac` target compiles it since slice 138-2a.
Slice 141-5 also changed `MacWebView.swift`: it adds `onRefused` and a check of the main-frame response.
Slice 138-2a moved `PageRecovery.swift` (phase 143, no UIKit) to `ios/Shared/`, unchanged. It replaced the endless reload in `MacWebView.swift`.
`pageStopped` is in `ios/Shared/AppModel.swift` since slice 143-1, and slice 138-2a wired the Mac to it. The endless reload also applied to child windows, and each child window now has its own limit.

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

The page does not change in milestone A, except for slice 138-4b (the passkey line).
The app defines the browser APIs that the page already uses, or it uses a name that the page already knows.

| Bridge | Direction | Contract | Slice |
| --- | --- | --- | --- |
| Shell mark and idle | both | `window.chalkDesktop = {shell: "chalk-macos/<version>", platform: "darwin", idle: {get, subscribe}}`, the shape in `desktop/src/preload.ts`. `web/src/presence/desktop-idle.ts` detects it. The handler is `chalkIdle`, and the bridge is `IdleBridge`. | 138-4a |
| Server screen | page to app, reply | handler `chalkShell`, `{op: "switchServer"}`, as in [PHASE-141-SERVERS.md](PHASE-141-SERVERS.md). The handler is `ShellBridge`. | 138-2a |
| Banners | page to app | A `window.Notification` shim. | 138-5 |
| Badge | page to app, reply | A `navigator.setAppBadge` and `navigator.clearAppBadge` shim. The handler is `chalkBadge`, `{op: "badge", count}`, and the bridge is `BadgeBridge`. | 138-6 |
| Push | page to app, reply | handler `chalkPush`, the phase 136 contract in `web/src/notify/ios-push.ts`. | 138-8 |

Rules for the bridge:

- Each handler answers only the main frame of the home server origin, as `PushBridge` does.
- The app registers no handler `chalkCalls` and no handler `chalkCallView`. A handler name is a contract with old pages, and phase 140-9d renamed `chalkCall` to `chalkCalls`. Calls stay in the web engine.
- The `chalkPush` bridge and the availability text in `web/src/notify/push.ts` and `PushSettings.tsx` belong to slice 138-8.

The shims are a design. Nobody measured them.
The `window.Notification` shim always replaces `window.Notification` in the main frame, because `Notification` exists in the web view and is unusable there (see "Driver run of 1 December 2026").
Its `requestPermission` always settles, from the Notification Center permission.
The badge shim defines `navigator.setAppBadge` and `navigator.clearAppBadge`, because the web view has neither. The page calls them only if they exist.
The page uses only `permission`, `requestPermission`, the constructor, `onclick`, and `close` of `Notification`.
Of the options of the constructor, the page uses only `title`, `body`, `tag`, and `silent`.
The permission value must be available synchronously, so the app injects it into the script at document start.
In milestone A, `web/src/notify/push.ts` still sees no `PushManager`, so the push settings stay unavailable.
The handlers `chalkNotify` and `chalkBadge` stay, and each shim sends its messages to one of them.

A document-start user script defines `window.chalkDesktop` and forwards `idle.get` to the `chalkIdle` handler. Slice 138-4a built it (`MacShellMark`). The app pushes the state to `subscribe` callers through a hidden `window.__chalkIdlePush`.

### Native parts

- Idle and lock: `CGEventSource.secondsSinceLastEventType` for idle time, the `com.apple.screenIsLocked` and `com.apple.screenIsUnlocked` distributed notifications, and the `NSWorkspace` wake, screens wake, and session notifications. Slice 138-4a built it (`MacIdle`). The values match `desktop/src/idle.ts`: a 15 s push, and a `locked` flag that comes from `CGSessionCopyCurrentDictionary` (`CGSSessionScreenIsLocked`) at each read. If the session gives no lock state, the last lock notification decides.
- Menu bar item: Open, Switch server, Check for updates, and Quit. Slice 138-3 built it as a SwiftUI `MenuBarExtra` with Open chalk, Switch Server…, and Quit chalk. Slice 138-10b added the update entries (see "Slice 138-10b"). A close of the window hides it, as `closeToTray` does in the Electron app.
- Server picker: `ServerScreen.swift` with `#if os(iOS)` guards on the three iOS-only modifiers. The list is `ios/Shared/ServerList.swift`, and it gives the macOS app the remembered server list that `desktop/src/config.ts` has. Slice 138-2a added the `chalkShell` handler. Slice 141-3 keeps only mute on macOS.
- Web view host: an `NSViewRepresentable` with the navigation rules of `ChalkWebView.swift`. Camera, microphone, and screen capture go only to the home server origin. `MacWebView` has no own permission rule for screen capture, so checklist item 5 records its behavior.
- Child windows: one `NSWindow` for each page pop-up, with the same navigation lock. The call pop-out of slices 104-6 and 104-7 uses this.
- Downloads: `WKDownloadDelegate` writes to the Downloads folder.
- Server address: https only. Since slice 138-2a, a Debug build also accepts plain http to `localhost`, `127.0.0.1`, and `::1`. Every other http address, and every http address in a Release build, stays rejected.
- Page recovery: `PageRecovery` and `pageStopped`. `pageStopped` exists since slice 143-1, and slice 138-2a wired the Mac to it.

Native calls on macOS stay in reserve.
The iOS app has native calls because iOS suspends the page. macOS has no equal app suspension, but the throttling of a web view is unmeasured.
Checklist item 4 decides.
If the web calls fail the measurement, the macOS app can use the call engine of phase 140.
That engine has the engine rules, the call grid, and WebRTC 157.0.0 with a universal macOS slice of 29 MB.

### Signing, release, and update

- The app has the hardened runtime and no App Sandbox. An app in the sandbox cannot replace its own bundle.
- The release job signs with a Developer ID certificate, notarizes with `notarytool`, and staples the ticket.
- The job builds one universal app and zips it two times, as `chalk-desktop-<version>-macos-arm64.zip` and `chalk-desktop-<version>-macos-x64.zip`. Each archive holds `chalk.app`. The names match the `chalk-desktop-*` glob, so `SHA256SUMS.desktop` and its Ed25519 signature cover them with no change to the signing steps.
- The Electron updater on the Mac reads these names. It needs `chalk.app/Contents/MacOS/chalk` in the zip (`desktop/src/selfupdate/updater.ts`). Slice 138-2a set `EXECUTABLE_NAME` to `chalk` (before it, the executable was `chalkMac`), because a rename of the executable after signing breaks the signature. The built product is `chalkMac.app`, and the job renames the bundle at packaging.
- The job takes the version from the tag, on the `xcodebuild` command line. The owner does not set it by hand. `MARKETING_VERSION` 0.14.1 in the project (the latest release, like the iOS target) only marks local builds, and `tools/ios-version.sh` stays as it is. The job sets `CURRENT_PROJECT_VERSION` to 1, because a new version starts at build 1 (the rule of [PHASE-144-VERSIONING.md](PHASE-144-VERSIONING.md) for iOS, and no rule existed for the Mac).
- The app takes the tag as its version, as the desktop build does (see [PHASE-144-VERSIONING.md](PHASE-144-VERSIONING.md)).
- `tools/desktop-changed.sh` must also compare `ios/chalkMac/` and `ios/Shared/`, and slice 138-9a changed it. It does not compare the project file, because each iOS upload changes that file. A settings-only change uses `force_desktop`. A Mac-only change then also gives Windows and Linux an update, and the owner accepts that cost.
- Before 138-11a, the native job kept its archives as the workflow artifact `native-macos`, so that an earlier upload did not start the swap too soon. Since 138-11a the artifact is `desktop-macos`, and the release job collects it (see "Slice 138-11a").
- The latest mark needs success of both desktop jobs, or both skipped (since 138-11a). If the native job fails, the mark is missing and no app updates.
- The updater is a Swift port of phase 105, in `ios/chalkMac/MacUpdate.swift` (slice 138-10a). It reads the same release, the same signed table, and the same pinned key as `desktop/src/selfupdate/key.ts`. It keeps the disk layout of phase 105: `chalk.app.next`, `.chalk-next`, and `chalk.app.old`.
- Like the Electron updater, it reads only `SHA256SUMS.desktop.ed25519`. It does not read the `.next` signature file of a key rotation.
- Before the swap, the updater also checks that the new bundle has a valid code signature from the same team. Slice 138-10 is the first to do this check. `PHASE-105-SELFUPDATE.md` only says that an update of a notarized app must be signed with that identity.
- The test `desktop/src/selfupdate/key-macos.test.ts` reads both key constants and fails when they differ.
- `client-min.json` (slice 144-2, planned) gets a `chalk-macos` row.

Developer ID certificate:

- The certificate comes from the paid account of the iOS app. The owner created it on 3 December 2026, before slice 138-9b. Before that day the keychain of the Mac build host held only an Apple Development identity.
- The Developer ID Application certificate is new, because the Apple Development and distribution certificates of iOS cannot sign this app.
- The owner exports the certificate with its private key as a `.p12` file. The owner stores it as the release secrets `MACOS_DEVID_P12_B64` (the file in base64) and `MACOS_DEVID_P12_PASSWORD`. The backup of the `.p12` file is the owner's, because Apple limits the number of these certificates.
- `notarytool` uses an App Store Connect API key of the same team. The owner stores it as the release secrets `MACOS_NOTARY_KEY_B64` (the `.p8` file in base64), `MACOS_NOTARY_KEY_ID`, and `MACOS_NOTARY_ISSUER_ID`.
- The owner stored all five secrets on 3 December 2026.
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
No account blocks any slice. The Developer ID certificate and the App Store Connect API key exist since 3 December 2026.

Milestone A: Electron is gone from macOS.

| Order | Slice | Content | Status |
| --- | --- | --- | --- |
| 1 | 138-1 | Measurement. Create the target and `ios/Shared/`. Load the home server in a bare window. Run the checklist below on the Mac. Create the phase doc, the tags line, and the index row. | compiles on the Mac (Debug build of 29 November 2026). Stop conditions passed on 1 December 2026. A driver run measured most of items 6 to 16 |
| 2 | 138-2a | The macOS 26 floor, `EXECUTABLE_NAME` `chalk`, the first macOS test target, and a compile check of the Mac target in `ci.yml` (moved from the test step of 138-9). It adds `PageRecovery` and wires the Mac to `pageStopped` (already in `AppModel.swift`, also for child windows). It adds the `chalkShell` handler (`ShellBridge` joins the target). It sets `WKPreferences.inactiveSchedulingPolicy` to `.none`, which keeps a hidden page running. It allows plain http to loopback in a debug build. The mute part stays in slice 141-3. | built, checked in the running app on 2 December 2026, except the child-window recovery |
| 3 | 138-2b | Window position memory, zoom, the edit menu, spell check, the app icon, and native print (moved from 138-7, because the recovery phrase page needs it). | built, checked in the running app except print |
| 4 | 138-7 | Gaps from 138-1. Each failed item gets a native path or a recorded limit that the owner accepts. Print of the phrase moved to 138-2b. | done, record only, with no code. Download, upload, and external link work. Passkeys are an accepted limit. Item 14 and print in the running app stay open |
| 5 | 138-3 | Menu bar item and hide on close. A call continues while the window is hidden. | built, checked in the running app on 3 December 2026 |
| 6 | 138-4a | Idle and lock detection through `window.chalkDesktop`, with the shell mark `chalk-macos/<version>`. Swift only, with no page change. | built, checked in the running app on 3 December 2026, except a second device that sees the owner as away |
| 7 | 138-4b | The page explains the passkey limit in both native Apple apps, Mac and iOS. The passkey sections stay visible, but one line replaces their buttons. The line says passkeys do not work in the chalk app and that the user must use a browser. It covers Settings, the "use a passkey instead" login, the passkey offer after recovery, passkey registration, and invite registration (see "Slice 138-7"). The owner did not measure iOS and chose to include it, because the WebKit rule is the same. | built, checked in the running app on 3 December 2026 for Settings only (see "Slice 138-4b") |
| 8 | 138-5 | Notification Center banners while the app runs, through the `Notification` shim. A click opens the channel. The shim always replaces `window.Notification` in the main frame, and `requestPermission` always settles. | built, checked in the running app on 3 December 2026. Open: the banner shows a generic icon. The signed build of slice 138-9b now exists for the test (see "Slice 138-5") |
| 9 | 138-6 | Dock badge through the `setAppBadge` shim, and the menu bar unread count. | built, checked in the running app on 3 December 2026. Not checked: the privacy screen, and a badge without a number (see "Slice 138-6") |
| 10 | 138-9a | The macOS build job in `release.yml`, the packaging script `tools/macos-native-package.sh`, and the change to `tools/desktop-changed.sh`. The archives have an ad-hoc signature. The compile check of the Mac target in `ci.yml` is in 138-2a. The job publishes nothing before 138-11a. | built, checked on the Mac build host on 3 December 2026. Not checked: a run on GitHub (see "Slice 138-9a") |
| 11 | 138-9b | Developer ID signature, notarization with `notarytool`, stapling, and the release secrets. Open decision: the Mac app and the iOS app share the bundle identifier `at.73c.chalk`, and the banner icon can depend on it (see "Slice 138-5"). A separate identifier moves the app storage, so the user signs in again and the page loses its stored identity. The owner decides this with the signing. | built, checked on the Mac on 3 December 2026. Not checked: a run on GitHub (see "Slice 138-9b") |
| 12 | 138-10a | The core of the self-update in Swift, with no menu and no dialog: version rules, the signed table, the bundle layout with activate and rollback, the team check of the code signature, and `prepare`. The key equality test in `desktop/`. | built, with tests (see "Slice 138-10a") |
| 13 | 138-10b | The check 20 s after the start and every 24 h. The menu items Check for Updates…, Restart to update to *X*, and Roll back to the previous version…. The dialogs. The relaunch (`open -n`, then quit). The download offer when the app folder is not writable. The version that the user rolled back from, stored in the settings. The cleanup at start. A test on the Mac that an update shows no keychain access dialog. | built. The owner checked an update and a rollback on the Mac on 3 December 2026. Not checked: an update from a GitHub release, the download offer for a folder without write access, and the daily timer (see "Slice 138-10b") |
| 14 | 138-11a | The parity review, the README download text, and the first native release, under the names of the Electron archives. It also has the server import from the Electron app, and the skip of the native version on a rollback to the Electron app. | built, rehearsed on the Mac on 3 December 2026, ships with the next release. Open: checks that the rehearsal did not cover (see "Slice 138-11a") |
| 15 | 138-11b | Removal of the darwin code in `desktop/`, one release later. | not started |
| 16 | 138-12 | A compact title bar for the Mac app, as in the Windows app (see "Tried: 138-12 compact title bar (stopped)"). | tried 9 December 2026, stopped, not built |

Milestone B: after the removal.

| Slice | Content | Status |
| --- | --- | --- |
| 138-8 | Native push: token registration for macOS, the entitlement, the extension, and the availability text in the page. Open from 138-5: the Mac app shows "this browser cannot receive push." in its notification settings. The text is true. It names a browser, so slice 138-8 words it for the app. | not started |

Mute on macOS is slice 141-3. Passkeys stay a known limit unless the measurement finds a path.

Commit messages are `phase 138-<slice>: <summary>`. The owner commits.

### Slice 138-11 in detail

Slice 138-11a is the first native release. The migration design applies to it.

- The parity review with the owner is before the tag.
- Remove the macOS row (`arm64 x64`) from the `desktop` matrix in `.github/workflows/release.yml`, with the ad-hoc signing and zip steps. The native job then uploads its archives under the same names (see "Signing, release, and update").
- The app keeps `chalk.app.old` while it is the Electron app (`org.chalk.desktop`), until a sign-in on a server works in the native app. A menu command returns to the Electron app. It first writes `skippedVersion` into the Electron `desktop.json`, so that Electron does not offer the same version again.
  Met in 138-11a. `BundleLayout.cleanup` always keeps `chalk.app.old`, and the native app removes it only through a later update. `rollBack` writes the skip first when `chalk.app.old` is the Electron app. The rehearsal showed `skippedVersion` 0.15.0 in `desktop.json` after the rollback.
- First start imports the servers from `~/Library/Application Support/chalk-desktop/desktop.json`. The app removes nothing in that folder.
  Met in 138-11a. `ElectronMigration` does the import (see "Slice 138-11a"). The rehearsal did not run it. Tests cover it.
- The new profile loses the session, the local verification records, the server pin, and the device settings. The pin and the verification records are security state, so the release text and the threat model must say it. The first contact with the server pins it again. The owner accepted this loss on 30 November 2026.
  Met in 138-11a. The threat model states it, and so do the CHANGELOG and the release body.
- macOS asks again for microphone, camera, screen recording, and notifications, because the bundle identifier changes.
- The installed Electron app (`/Applications/chalk.app`, version 0.12.4) has the bundle identifier `org.chalk.desktop` and the icon file `electron.icns`. The native app has `at.73c.chalk`. When the native app replaces the Electron app at the same path, macOS treats it as a new app. It has new camera, microphone, and notification permissions, and new notification settings.
- In the rehearsal, check if the Electron app shows the default icon of Electron.
- After the swap, the user signs in again. The encryption phrase is not always necessary. After a login with password and TOTP, the page unlocks the identity from the stored wrap (`web/src/auth/seed-unlock.ts`). The phrase is necessary after a passkey login, if the server holds no password wrap, or if the unlock fails.
- Below macOS 26, the old updater does not check the macOS version. It swaps, and the new app does not start. This includes macOS 14 and 15, where Electron runs today. The user must rename `chalk.app.old` to `chalk.app`. The release text must say this before the tag is pushed. No earlier release can guard it safely, because a Mac can skip that release.
  Met in 138-11a. The release body says it. The rehearsal did not cover macOS below 26, and the owner accepted that.
- If `/Applications` is not writable, the old updater installs into its data folder. Two apps then exist. Checklist item 17 covers this case.
- A rehearsal of the swap runs on the Mac against a local feed with a throwaway key, before the tag.
  Done on 3 December 2026 (see "Rehearsal of 3 December 2026").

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
The driver run of 1 December 2026 measured most of items 6 to 16. Items 14 and 17 are open. The owner closed items 7 and 9 on 3 December 2026 (see "Slice 138-7").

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
- The product name is `chalkMac`, so the bundle is `chalkMac.app`, not `chalk.app`. The project file names a target product by its path in the Products group, and `chalk.app` is already the iOS product. Two products with one path would collide. The display name is `chalk`, but the app menu has the name `chalkMac`. Slice 138-9a gives the archive `chalk.app`.
- The target has no asset catalog and no app icon yet. The app has the generic icon in the measurement build. Slice 138-2b added the icon.
- Slice 138-1 had no macOS test target. Slice 138-2a added `chalkMacTests`.
  For 138-1 the Mac check was to build the `chalkMac` scheme, and to run `xcodebuild test` for the `chalk` scheme. The second run proves that the file move did not break the iOS app.
- 138-1 does not define `window.chalkDesktop`. That arrived in 138-4a.
- The web view uses only public WebKit API.
  If screen share fails in the measurement, a private WebKit preference is one possible path. That decision belongs to slice 138-7.
- In slice 138-1 the deployment target was macOS 14.0. The native floor is macOS 26, and slice 138-2a set it.

### The `chalkMac` target

The target has these settings:

- Folders: `Shared` (members `chalk` and `chalkMac`), `chalkMac` (member `chalkMac`), and `SharedTests` (members `chalkTests` and `chalkMacTests`, since slice 138-2a).
- SDK: `macosx`. Deployment target: macOS 26.0 (14.0 in slice 138-1).
- Hardened runtime: on. App Sandbox: off (`ENABLE_APP_SANDBOX` is `NO`).
- Entitlements: `chalkMac/chalkMac.entitlements`.
- Executable: `chalk`, from `EXECUTABLE_NAME` (slice 138-2a). In slice 138-1 it was `chalkMac`.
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
| 6 | Select a different output device in the call settings (`setSinkId`). | Owner: the output devices seem ok (owner, 1 December 2026). `setSinkId` exists. Not stated: which devices. |
| 7 | Register and use a passkey. | Fails (3 December 2026). `PublicKeyCredential` exists. Registration in Settings shows "passkey creation was cancelled." The owner accepted passkeys as a limit (see "Slice 138-7"). |
| 8 | Read `typeof Notification` and `navigator.serviceWorker` in the page. | `typeof Notification` is `"function"` with permission `"default"`, and `new Notification` fires an error. Not established: if `requestPermission` settles. `serviceWorker` is in `navigator` with 0 registrations, and `PushManager` is false (owner, 1 December 2026). |
| 9 | Download an attachment and print the recovery phrase page. | Download: good (3 December 2026, see "Slice 138-7"). Print: no dialog in 138-1 (see item 15). Slice 138-2b added print, and it is open in the running app. |
| 10 | Open the call pop-out window. | Opened, and the video played (driver run, 1 December 2026). The call continued after close. |
| 11 | Check that call audio starts without a click in the page (audio autoplay in a call). | Pass. After a leave and rejoin by script with no user gesture, the audio element played and advanced. The stream was silent (driver run, 1 December 2026). |
| 12 | Open the call pop-out window on a second display. | The video kept playing after a move to the second (built-in) display. A natively closed `window.open` window reported `closed` true and fired `pagehide` (driver run, 1 December 2026). |
| 13 | Hide the window for more than 10 minutes, and receive a message. Record the state of the page when the window returns. | Without a call, the page stopped when hidden (see "Driver run of 1 December 2026"). `inactiveSchedulingPolicy` `.none` fixes it for 10 min. Longer runs are open. |
| 14 | Put the Mac to sleep, wake it, and check that the page reconnects. | Open. |
| 15 | Call `window.print` in the page. Record the result. | No dialog. The owner answered "no" (owner, 1 December 2026). |
| 16 | Call `navigator.setAppBadge` in the page. Record the result. | `navigator.setAppBadge` is undefined (owner, 1 December 2026). The shim of 138-6 is necessary, and it defines the function (see "Slice 138-6"). |
| 17 | Swap the app with the Electron updater while `/Applications` is not writable. Record where the app installs. This check belongs to the rehearsal of slice 138-11a. | |

Item 4 had a debugger attached in the owner run. The driver run repeated it without one. It decides if slice 138-3 needs a native measure against web view throttling. It also decides if the native calls in reserve are necessary.
Item 5 also records the behavior of `MacWebView`, which has no own permission rule for screen capture.
Item 7 failed, because Apple ties passkeys in an app to domains listed at build time.
The result is recorded, and passkeys stay a known limit (see "Slice 138-7").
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
Items 6 to 16 are in the next subsection.

The developer built an ad-hoc build of HEAD with deployment target 26.0 for arm64 and x86_64. It compiled. It was unsigned, and nobody started it.

Finding: the owner saved a wrong https address, a site that is not chalk, and the app loaded it.
The owner left the page with **Switch Server…** on the Mac.
A trace of the code shows that on iOS no exit exists on such a page.
The trace also shows that a single saved server opens again at each start.
Nobody ran this on an iOS device.
Slice 141-5 (probe before save) is built for iOS and for the Mac code, and the owner approved it on 1 December 2026. See [PHASE-141-SERVERS.md](PHASE-141-SERVERS.md). Nobody ran the Mac app with it.

### Driver run of 1 December 2026

The developer ran a second measurement. It replaces the Finder repeat that the owner did not state.
The build was an ad-hoc signed copy of the Mac target at commit 3417447 (before slice 141-5). It had its own identifier, no hardened runtime, and a small test driver.
It started without a debugger on macOS 27.2.1, arm64, on AC power.
The server was a local throwaway chalkd (TLS proxy, SSH tunnel, own database, removed afterwards).
The second participant was a headless Chromium bot.
This build is not the Developer ID build. The owner run had the hardened runtime, and this run did not. A Developer ID build is not measured.

Calls (item 4). The page reported hidden in all three runs.

- Covered 5 min, app hidden 5 min, and minimized 5 min gave the same result.
- About 50 packets/s flowed both ways, and the bot never saw a second below 25.
- The Mac had no bad 20 s window, and concealed audio was at most 0.02 %.
- The microphone sound reached the bot in all three runs (audio energy not 0).
- The bot was muted, so the received direction is packets and playback progress only.
- One minute visible before the runs gave the same numbers, but both sides were muted (chalk joins muted).

Other items:

- Item 11: the audio element played with no user gesture.
- Items 10 and 12: a first run looked like a stuck pop-out button. The driver held the web view. There is no defect.
- Item 13, no call, first run: the window was hidden 11.5 min. Timers stood still for up to 448 s. A message sent after 10.5 min did not appear in the next 60 s. It appeared when the driver woke the page. The socket reported open.

Keep-awake run. The window was hidden 10 min for each mode, the driver timer was stopped, and messages were sent at 2, 5.5, and 9 min.

| Mode | Messages | Longest timer gap |
| --- | --- | --- |
| `inactiveSchedulingPolicy` `.none` and `ProcessInfo.beginActivity(userInitiatedAllowingIdleSystemSleep)` | All three shown within 0.4 s | 2 s |
| `beginActivity` only | First shown after 0.3 s. The second and third did not arrive while hidden, nor in about 8 s after the window returned | 387 s |
| `inactiveSchedulingPolicy` `.none` only | All three shown within 0.3 s | 2 s |
| Neither (control) | First shown after 0.2 s. The second and third did not arrive in the same time | 386 s |

No mode closed the socket, and the page was the same in all modes.
While the app is awake and hidden, 1 s timers run about every 2 s.

Conclusion: `WKPreferences.inactiveSchedulingPolicy = .none` alone keeps a hidden page running for 10 min.
`beginActivity` alone does not, and this result does not need it.
The setting is public API on macOS 14. The Apple header text describes web views that are detached from windows.
Without it, notifications (138-5), the badge (138-6), and hide on close (138-3) cannot work while the window is hidden.
Slice 138-2a set it. The measurement of the running app with it set is open.
Open: runs longer than 10 min (hours), battery power and energy cost, Low Power Mode, display off, sleep (item 14), and the signed release build.
Open and unknown: why no frames arrived in the 8 s after the return in the two failing modes.

Owner console results:

- `Notification` is a function with permission `"default"`. `new Notification` fires an error. Nobody established if `requestPermission` settles.
- `navigator.setAppBadge` is undefined. `serviceWorker` is in `navigator` with 0 registrations. `PushManager` is false.
- `PublicKeyCredential` is a function, and `setSinkId` is true.
- `window.print` shows no dialog. The owner answered "no".

Design change for 138-5: the `Notification` shim always replaces `window.Notification` in the main frame, because a rule "only where the page lacks it" does nothing here.
`requestPermission` always settles, from the Notification Center permission.
The badge shim rule does not change.

Other findings:

- WebKit keeps a "WebCrypto Master Key" in the login keychain. After a rebuild of the ad-hoc copy under the same identifier, the page stopped answering during sign-in. The process was idle and SecurityAgent ran. Under a fresh identifier, the sign-in worked.
- The likely cause is a keychain access dialog, because the signature changed. The cause is not proven.
- Slice 138-10b tested that an update shows no such dialog. The answer is in "Slice 138-10b": an update of the Developer ID app shows no dialog after one Always Allow.
- The server pin refused a replaced throwaway server identity in the Mac web view, as designed. It happened once.
- The macOS microphone prompt keeps the page in "joining…" until the user answers it.

Plan decision by the owner (1 and 2 December 2026): slice 138-2 is split into 138-2a and 138-2b (see "Slices").

## Slice 138-2a

Status: built. The owner checked it in the running app on 2 December 2026, except the recovery of a child window.
The owner measured the test suites on the Mac on 2 December 2026.

What the slice does:

- It moves `PageRecovery.swift` and `ShellBridge.swift` from `ios/chalk/` to `ios/Shared/`, unchanged, so that `chalkMac` compiles them.
- It sets the deployment target of `chalkMac` to 26.0 and `EXECUTABLE_NAME` to `chalk`.
- `MacWebView` has the new callbacks `onStopped` and `onSwitchServer`.
- `MacWebView` sets `inactiveSchedulingPolicy` to `.none` and registers the `chalkShell` handler (`ShellBridge`).
- The web content termination handler uses `PageRecovery`. Three terminations in 60 s give up. The main window then calls `onStopped`, and the app shows the server screen with the `pageStopped` message. A child window closes.
- The Mac passes `background: false`, because the system does not suspend a Mac app in the background as it does an iOS app. A reload never waits.
- `chalkMacApp.swift` wires `onStopped` to `model.pageStopped()` and `onSwitchServer` to `model.chooseServer()`.
- `ServerAddress.loopbackHTTP` is true only in a Debug build. Then `normalize` accepts plain http to `localhost`, `127.0.0.1`, and `::1`. The parameter `loopbackHTTP:` of `normalize` lets the tests check both rules.
- The new unit-test target `chalkMacTests` has `chalkMac` as host. The tests run inside the real app, with its real bundle identifier and its saved server. For this reason, a test host (the environment variable `XCTestConfigurationFilePath` is set) shows a placeholder text and opens no server.
- The new folder `ios/SharedTests/` holds the tests that run on both platforms: `RulesTests.swift` (`ServerAddress` and `LinkRule`), `ServerListTests.swift`, `ServerProbeTests.swift`, and `PageRecoveryTests.swift`. Each file imports `chalk` on iOS and `chalkMac` on macOS.
- The iOS-only suites moved to `ios/chalkTests/GroundRuleTests.swift` and `ios/chalkTests/PhoneRulesTests.swift`.
- The new shared scheme is `ios/chalk.xcodeproj/xcshareddata/xcschemes/chalkMac.xcscheme`.
- The `ios` job in `.github/workflows/ci.yml` has the new step "swift tests on macOS". It runs `xcodebuild test` for the scheme `chalkMac` with an ad-hoc signature.

Measured on the Mac on 2 December 2026:

- The macOS suite passes 41 tests in 5 suites.
- The iOS suite passes 120 tests in 20 suites in the simulator.
- The built app has the executable `chalk` and `LSMinimumSystemVersion` 26.0.

Checks in the running app, measured on 2 December 2026:
The build was the Debug build of the owner in Xcode, signed with the development team, with the hardened runtime.

1. Plain http to loopback passed. The server screen accepted `http://localhost:8447`, a local chalkd that `ssh -R` forwarded to the Mac. The server check passed and the page loaded. The app has no `NSAppTransportSecurity` key, so no App Transport Security exception was necessary.
2. **Switch Server** from the user menu of the page (the `chalkShell` handler) opened the server screen. It passed.
3. The first start of the build with the renamed executable `chalk` showed no keychain dialog. It passed.
4. Page recovery of the main window passed. The test killed the web content process of the app with `kill -9` three times, 8 s apart (13:11:04, 13:11:12, and 13:11:20).
   After the first and the second kill, a new process started and the page reloaded, with a short flicker.
   After the third kill, no new process started. The server screen showed "The page of localhost stopped repeatedly. Open the server to try again."
5. Open: the recovery of a child (pop-out) window. Nobody measured it. Only the code shows that a child window closes after three terminations in 60 s.
6. Open: the hidden-page run with `inactiveSchedulingPolicy` set (see "Driver run of 1 December 2026").
   The plan: once the app is ready, the owner tests the first local build in daily use for some days.

To repeat check 4, make all three kills within 60 s. A first try did not count, because the first kill was more than 60 s before the third.

Fixed in this slice: the `ios` step of `ci.yml` ran with `CODE_SIGNING_ALLOWED=NO`.
With no signature, the test `keychainRoundTrip` in `PushTests` failed, because the keychain needs a signature.
The step now runs with `CODE_SIGN_IDENTITY=-`, `CODE_SIGN_STYLE=Manual`, and `DEVELOPMENT_TEAM=`, the same flags as the macOS step, so it signs ad hoc.
With these flags the full iOS suite (120 tests in 20 suites, including `keychainRoundTrip`) passed on the Mac on 2 December 2026.

## Slice 138-2b

Status: built. The owner checked it in the running app on macOS 26, except print.

What the slice does:

- View menu: **Reload Page** (⌘R), **Actual Size** (⌘0), **Zoom In** (⌘+), and **Zoom Out** (⌘-). The shortcut is ⌘+ and not ⌘=, because on a German keyboard + is its own key.
- The zoom steps are in `ios/Shared/PageZoom.swift`, from 50 % to 300 %.
- The class `MacPage` in `chalkMacApp.swift` holds the page for the menu commands. It saves the zoom under the key `pageZoom`, clamps the value on load, and applies it to each new page.
- Edit menu: **Spelling and Grammar** has **Check Spelling While Typing**. It is on by default, because the app registers the key `WebContinuousSpellCheckingEnabled` as true.
- Help menu: the dead item "chalk Help" is gone (`CommandGroup(replacing: .help) {}`). macOS keeps the Help menu with only its search field. This is accepted on purpose.
- App icon: `ios/chalkMac/Assets.xcassets/AppIcon.appiconset`, rendered from `desktop/icons/icon.icns` of the Electron app. `ASSETCATALOG_COMPILER_APPICON_NAME` is set in the project.
- Native print: `ShellBridge` has the request `print` (`ShellRequest.print`). `ShellBridge.printScript` replaces `window.print` with a `chalkShell` message. Only the Mac passes `onPrint`, so on iOS `print` stays an unknown request.
- `MacWebView.print` runs `WKWebView.printOperation`. The view of the operation needs its frame set, or the print has blank pages.
- Window position: SwiftUI `Window` already saves its frame. The slice has no code for it.

Measured on macOS 26:

- The default Edit menu of SwiftUI has no Spelling submenu.
- WKWebView has spell check off by default.
- WKWebView answers `toggleContinuousSpellChecking:`, although the SDK does not declare it. The app therefore sends the action with `NSApp.sendAction`.
- A user script with `forMainFrameOnly` is injected into the `about:blank` child that `window.open("")` makes. After `document.write`, its message has `isMainFrame` true and the server origin. The print window of the recovery phrase therefore prints itself.
- An iframe cannot print.
- `ios/chalkMacTests/MacShellTests.swift` covers these three print results.
- Launch Services caches icons by path. After the first build with an icon, the Dock showed the blank placeholder. Register the bundle again with `lsregister -f` to show the icon.
- The files `icon_16x16.png` and `icon_32x32.png` were noise. The small sizes in `icon.icns` use old formats, and the extraction decoded them wrong. The developer rendered both again from the 1024 px master on 3 December 2026. The larger sizes were correct. For this reason the Dock showed the right icon, and Finder and the keychain dialog showed noise or a generic icon. After the fix, Finder and the Dock show the right icon.

Update of 3 December 2026:

- `ios/chalkMac/AppIcon.icon` is a macOS 26 icon made in Icon Composer. It has `icon.json` and `Assets/chalk-glyph-1024.png`. The green chalk mark is one layer with scale 0.88. The fill is an automatic gradient from `#080b0d`, and the Liquid Glass effects are on.
- The name equals the name of `AppIcon.appiconset`, so `actool` compiles both into `Assets.car`. It has an `IconImageStack` with light, dark, and tinted appearances, and the old sizes and `AppIcon.icns` as fallback.
- The project file needs no change, because `ios/chalkMac` is a synchronized folder.
- Reason: macOS 26 draws an app that has only an old-style icon shrunk on a grey platter.
- Scale 0.75 made the mark look too small in the Dock next to the old icon. At scale 1.0 the tail of the bubble was cut off. The owner has not yet judged 0.88 in the Dock.
- The macOS suite passes 82 tests with the icon.
- `MARKETING_VERSION` of the `chalkMac` target in `ios/chalk.xcodeproj/project.xcproj` is now 0.14.1, the latest release, like the iOS target. It only marks local builds. The release job sets the version from the tag.

Fixed in this slice: since slice 138-2a, the shared tests wrote `chalk-tests-*.plist` files into the real `~/Library/Preferences` on each macOS run.
A cleanup in `deinit` never runs, because Swift Testing keeps the suite instances.
Removal of the files fails, because the preferences daemon writes them again.
The app code now saves through the protocol `SettingsStore` (`ios/Shared/SettingsStore.swift`), which `UserDefaults` implements.
The tests use the in-memory `MemorySettings` (`ios/SharedTests/MemorySettings.swift`). A test run leaves no file.

Measured on the Mac:

- The macOS suite passes 55 tests in 9 suites.
- The iOS suite passes 124 tests in 21 suites.

The owner checked these in the running app on macOS 26:

- The icon
- The zoom, and its persistence across a restart
- The window position across a restart
- The spelling underline and the suggestions
- **Reload Page**
- The missing Help item

Open: print in the running app. Check **Print** from the page, and check the print window of the recovery phrase. Only the tests cover both.

## Slice 138-7

Status: done, record only. The slice needed no code, because the Mac app already had the paths from 138-1.
The owner checked these in the running app on 3 December 2026.
The build was the Debug build from Xcode on macOS 26, after commit 9d3f42e, with the ngrok server.

Results:

- Download (item 9): an attachment lands in Downloads, and Finder opens with the file selected. A second download of the same file gets a free name ("name 2.ext"). Good.
- Upload: the attach button of the composer opens the file panel as a sheet on the window, and the upload works. Good.
- External link: an https link in a message opens in the default browser, not in the app. Good.
- Passkey (item 7): registration in Settings shows "passkey creation was cancelled." The owner accepted passkeys as a known limit.
- Sleep and wake (item 14), and print of the recovery phrase page in the running app: not tested. The owner deferred both. They stay open.

Cause of the passkey result. A code trace shows it. Nobody measured it on the device.
WebKit in an app refuses WebAuthn for a relying party domain that is not an associated domain compiled into the app.
It raises `NotAllowedError`, and `classifyWebAuthnError` in the page maps every `NotAllowedError` to `user_cancelled`.
Each self-hosted server has its own domain, so no build-time list can name them.

The misleading message stays for now.
The page reads no shell mark before it offers passkeys.
A page change that hides or explains the passkey section in the native apps belongs to slice 138-4b.
The iOS app has the same gap. Nobody tried it there, and slice 138-4b includes it.

## Slice 138-3

Status: built. The owner checked it in the running app on 3 December 2026.
The build was the Debug build from Xcode on macOS 26, with the ngrok server.

Problem. SwiftUI destroys the window on a close.
The `WKWebView` is created in `makeNSView`, and nothing outside the window holds it.
A close therefore ended a call and the socket, and nothing could reopen the window.

What the slice does:

- `ios/chalkMac/MainWindow.swift` is new. `MainWindow` holds the main `NSWindow` weakly. `adopt` takes the window, and `show` brings it back, deminiaturizes it, and activates the app.
- `HideOnClose` is an `NSWindowDelegate` in front of the delegate of SwiftUI. `windowShouldClose` orders the window out and returns false.
- `HideOnClose` passes every other delegate call to the delegate it replaced, through `responds(to:)` and `forwardingTarget(for:)`.
- The window holds its delegate weakly, so `HideOnClose` is an associated object of the window.
- A close in full screen leaves full screen first and hides the window on `windowDidExitFullScreen`. An ordered-out full screen window leaves an empty full screen space.
- `MainWindowReader` is an `NSViewRepresentable`. Its view gives its window to `MainWindow` in `viewDidMoveToWindow`.
- `MacAppDelegate` shows the hidden window in `applicationShouldHandleReopen`, which a click on the Dock icon calls. `applicationShouldTerminateAfterLastWindowClosed` returns false.
- `chalkMacApp.swift` adds `@NSApplicationDelegateAdaptor`, `.background(MainWindowReader())`, and a `MenuBarExtra` with **Open chalk**, **Switch Server…**, and **Quit chalk**.
- The menu bar icon is `ios/chalkMac/Assets.xcassets/MenuIcon.imageset`. It is a template image (18 pt, at 1x and 2x) made from the green strokes of `desktop/icons/icon.png`. The Electron tray uses the colour icon. The template follows the menu bar color in light and dark mode.

Decision. The app has no setting that turns hide on close off.
The Electron app has `closeToTray` in its picker page.
On the Mac, a close that keeps the app running is standard.
**Command-Q** and **Quit chalk** end the app.

Tests, suite `MacMainWindowTests` in `ios/chalkMacTests/MacShellTests.swift`:

- A close hides the window, and the delegate behind sees no close.
- Other delegate calls reach the delegate behind.
- A second install changes nothing.
- The main window of the test host has `HideOnClose`, and the app does not quit after the last window closes.

Measured on the Mac: the macOS suite passes 59 tests in 10 suites, and the iOS suite passes 124 tests in 21 suites.

The owner checked these in the running app on 3 December 2026, and all were good:

- The menu bar icon.
- A close hides the window. The app stays in the Dock and in the menu bar.
- A click on the Dock icon shows the page as it was, with no reload.
- **Open chalk** and **Switch Server…**.
- Full screen, then **Command-W**: the window leaves full screen and hides.
- **Command-Q** and **Quit chalk** end the app.
- With a helper bot user on the dev server, two messages that arrived while the window was hidden showed, and the page played its sound. No Dock badge and no banner showed, as expected. Those belong to slices 138-6 and 138-5.
- In a call with the bot (its fake microphone played a spoken count), the audio kept playing after the window closed. The call was still running when the window came back.

Hidden-page runs of more than 10 minutes stay open (see "Driver run of 1 December 2026").

## Slice 138-4a

Status: built. The owner checked it in the running app on 3 December 2026.
The build was the Debug build from Xcode on macOS 26, with the ngrok server.

Decision of the owner (3 December 2026). Slice 138-4 is split:

- 138-4a: idle and lock detection through `window.chalkDesktop`, with the shell mark `chalk-macos/<version>`. Swift only, with no page change.
- 138-4b: the page explains the passkey limit in both native Apple apps, Mac and iOS. It is built (see "Slice 138-4b").

What the slice does. The page needed no change, because `web/src/presence/desktop-idle.ts` detects `chalkDesktop` by its shape.
The away logic and the Settings away section switch on in the Mac app.

- `ios/chalkMac/MacIdle.swift` is new.
- `MacShellMark.script(version:)` returns a document-start script. It defines a frozen, non-configurable `window.chalkDesktop = {shell: "chalk-macos/<version>", platform: "darwin", idle: {get, subscribe}}`, the shape of `desktop/src/preload.ts`. The script keeps only letters, digits, and dots of the version, as the iOS shell mark does.
- `idle.get` asks the `chalkIdle` handler. `idle.subscribe` returns a function that unsubscribes. A hidden, non-enumerable `window.__chalkIdlePush` gives native pushes to the subscribers.
- `IdleBridge` is the `chalkIdle` handler. It answers `get` only for the main frame of the server origin, as `ShellBridge` does.
- `MacIdle` reads the idle time with `CGEventSource.secondsSinceLastEventType`. It reads the lock state from `CGSessionCopyCurrentDictionary` (`CGSSessionScreenIsLocked`) at each read, so a missed notification cannot leave a stale lock. Phase 104-5 fixed the same problem in the Electron app. If the session gives no lock state, the last lock notification decides.
- `IdleState.reading(idleSeconds:sessionLocked:eventLocked:)` is the pure rule. A negative or non-finite idle time gives 0 ms.
- `MacIdle` pushes to the attached pages every 15 s. It also pushes at once on the `com.apple.screenIsLocked` and `com.apple.screenIsUnlocked` distributed notifications, and on the wake, screens wake, and session active and resign notifications of `NSWorkspace`. These are the values of `desktop/src/idle.ts`.
- `MacWebView.swift` registers `IdleBridge` and the mark script, and attaches the main web view to `MacIdle`.

Tests, suite `MacIdleTests` in `ios/chalkMacTests/MacShellTests.swift` (7):

- The mark has the Mac shell and platform, and it is frozen.
- The version cannot end the string.
- `get` answers the server page.
- `get` answers null on another origin.
- Pushes reach subscribers until they unsubscribe.
- The reading rule.
- The system read gives a plausible state.

Measured on the Mac: the macOS suite passes 66 tests in 11 suites.

The owner checked these in the running app on 3 December 2026, and all were good:

- The Settings away section shows.
- `chalkDesktop.shell` is "chalk-macos/0.12.5".
- `get` answers `{idleMs, locked: false}`.
- Pushes arrive every 15 s.
- A lock with **Control-Command-Q** pushed `locked: true` at once, and the next timer push kept it.
- The unlock pushed `locked: false` at once, with `idleMs` equal to the time since the last input.
- `idleMs` dropped after new input.

Not checked: a second device that sees the owner as away.

## Slice 138-4b

Status: built. The owner checked the Settings passkey section in the running app on 3 December 2026.
The build was the Debug build from Xcode on macOS 26, with the ngrok server rebuilt with the new bundle.

Why. WebKit in an app refuses WebAuthn for a domain that is not an associated domain compiled into the app.
Each self-hosted server has its own domain.
The page showed "passkey creation was cancelled.", because `classifyWebAuthnError` maps `NotAllowedError` to `user_cancelled`.
Slice 138-7 measured this on the Mac. Nobody measured it on iOS.
The owner chose to include the iOS app, because the WebKit rule is the same.

What changed, in `web/src` only:

- `nativeAppPresent(w)` in `ios-shell.ts` is true for the iOS mark (`chalkIOS.shell`, "chalk-ios/...") and for the macOS mark (`chalkDesktop.shell`, "chalk-macos/..."). It is false for the Electron app ("chalk-desktop/...") and for browsers.
- `NATIVE_PASSKEY_NOTE` and `NATIVE_INVITE_NOTE` are the two notes.
- In a native app, the page replaces each passkey action with a note:
  - `ProfilePanel.tsx`: in Settings, under passkeys, the name field and "add a passkey to this device". The list of passkeys stays, so the user can still remove one.
  - `PasswordLoginScreen.tsx`: "use a passkey instead".
  - `AddPasskeyAfterRecoveryScreen.tsx`: the name field and the add button. "skip for now" stays. The hint "you can add a passkey later from your profile" is hidden.
  - `RegisterFromInviteScreen.tsx`: "accept invite & register". An invite still registers with a passkey first (see the deferred cleanup in `docs/open-items.md`), so the user must open the invite link in a browser.

Tests: `ios-shell.test.ts` has one new test for `nativeAppPresent`. The web suite passed 2207 tests. No DOM test covers the screens.

The owner checked these on 3 December 2026 in the Mac app:

- Settings, passkeys: the note shows, and there is no add button.
- A browser still shows "add a passkey to this device".

Not checked: the note on the login screen, the passkey offer after recovery, the invite screen, and the iOS app.

## Slice 138-5

Status: built. The owner checked it in the running app on 3 December 2026.
The build was the Debug build from Xcode on macOS 26, with the ngrok dev server and a helper bot user that mentions the owner.
The page needed no change.

Why. The page shows banners through `window.Notification`, and `web/src/notify/banners.ts` uses it.
WebKit in the app has no working `Notification` (checklist item 8), so the app must supply one.

Design, all in Swift in `ios/chalkMac/MacNotify.swift`:

- `MacNotifyScript.script(permission:)` is a script that runs at document start in the main frame, in the page world. It replaces `window.Notification` with a class that cannot be written or configured. The class has the parts that `banners.ts` uses: the constructor with a title and `{body, tag, silent}`, `onclick`, `onshow`, `onerror`, `onclose` and their events, `close()`, `permission`, and `requestPermission`. `requestPermission` takes a callback or returns a promise, and it always settles.
- The permission in the script can be older than the system setting. At load the page asks the app for the current permission. A first version put only the permission into the script. After a restart the app had not read it yet, so the page started with "default" and showed no banner.
- `__chalkNotifyClick` and `__chalkNotifyPermission` are hidden functions. The app calls them to fire a click and to give a new permission.
- `NotifyBridge` is the `chalkNotify` reply handler. It answers only the main frame of the server origin. The operations are `permission`, `request`, `show`, and `close`. `show` works only with the permission granted. If Notification Center refuses a banner, the reply is "refused", and the page gets an `error` event.
- `Notifier` is a protocol for the part of Notification Center that the page needs, so the tests can replace it. `MacNotifier` implements it with `UNUserNotificationCenter`.
- `NotifyRegistry` holds the banner identifiers. A banner with a tag uses the tag as its identifier. A new banner with the same tag replaces the old one, as in a browser. A close of an older notification with the same tag does not remove the newer banner.
- `MacNotifier` maps `notDetermined`, `denied`, and every other status to "default", "denied", and "granted". It reads the permission again when the app becomes active, and it gives the new value to the pages.
- Banners are silent when the page asks for it, because the page plays its own sounds.
- Banners also show while the app is in front (`.banner` and `.list`), because the page already decides when a banner is useful.
- A click on a banner shows the main window with `MainWindow.show`. It then fires `click` on the page notification, and `onclick` opens the channel.
- On a refusal, the app logs "chalk notify: Notification Center refused a banner".
- `MacWebView` registers the handler and the script and attaches the view to `MacNotifier`. `MacAppDelegate.applicationDidFinishLaunching` starts `MacNotifier`, except in the test host.

Rejected: a separate request for each tag. The tag as identifier gives the replace rule with no extra state.

Tests: the suite `MacNotifyTests` in `ios/chalkMacTests/MacShellTests.swift` has 11 tests. A `FakeNotifier` replaces Notification Center. The tests cover:

- The shim is present, with the permission.
- A notification becomes a banner with title, body, tag, and silent, and fires `show`.
- With no permission, no banner shows and the page gets an error.
- A refused banner fires `error`.
- `requestPermission` settles with the answer, through the promise and through the callback.
- The page gets the current permission at load.
- A click reaches `onclick` with the right `this`.
- `close` removes the banner one time.
- Another origin gets no banner.
- The tag replace rule and the rule for the close of an older notification.
- The permission mapping.

On the Mac the macOS suite passed 77 tests in 12 suites.

The owner checked these on 3 December 2026:

- The banner shows "<sender> mentioned you in #<channel>" with the message while the window is hidden.
- A click shows the window with the channel open.
- No banner shows while the owner reads that channel in a visible window.

Findings from the check:

- The first run showed no banner. A scheduled Focus (Work) was on and silenced chalk. After the owner changed the Focus, banners showed.
- Two behaviors look like faults in a test, but they are the design of chalk. They are the same in a browser and in Electron. By default only priority 4 (mentions and direct messages) gets a banner, and plain channel messages do not. Every session starts parked, because the Parking Lot is the start screen, and a parked page shows no OS banners. A test needs a mention and an open channel.

Open:

- The banner shows a generic placeholder icon. The cause is unknown. The owner set the banner icon aside on 3 December 2026, and it stays open. The permission prompt, Finder, and the Dock show the right icon. The chalk row in **System Settings** > **Notifications** and the Notification Center banner show the generic placeholder. The prompt takes the icon from the running app. The settings row and the banners come from the notification service, which finds the app by its bundle identifier.
- Investigation of 3 December 2026, all on the owner's Mac, all without result:
  - The notification service database (`~/Library/Group Containers/group.com.apple.usernoted/db2/db`) stores only the bundle identifier of each app. It stores no path and no icon.
  - Spotlight finds every copy of the app on disk, and Launch Services registers each one again. An unregister lasts only until the next index. All copies use `at.73c.chalk`. They are old Mac builds in the `build/` folders of the checkout, test builds in `/tmp`, iOS simulator builds, iOS device builds, and iOS archives. The owner removed the two old Mac builds that had no icon.
  - Tried: removing chalk from **System Settings** > **Notifications** and allowing it again.
  - Tried: a restart of `usernoted`, `iconservicesagent`, and `NotificationCenter`.
  - Tried: a reboot, and a new version (0.14.1).
  - Tried: deleting the per-user IconServices index, `$(getconf DARWIN_USER_CACHE_DIR)com.apple.iconservices/store.index`, after `lsregister -f`.
  - Tried: the macOS 26 icon `AppIcon.icon` (see "Slice 138-2b").
  - Tried: a copy of the app in `/Applications` ("chalk native.app") as the only registered Mac copy.
  - Not tried: clearing the system icon store `/Library/Caches/com.apple.iconservices.store`. It needs `sudo`.
  - Not tried: a notarized release on a Mac that never had a chalk build.
  - Public reports used:
    - flashmind-labs/beep#1256: IconServices caches icons by bundle identifier in the per-user `store.index`.
    - juev/hermes-macos#4: duplicate Launch Services records.
    - TrussC-org/TrussC#1378 and PR #1400: the macOS 26 platter, and `Assets.car` with an Icon Composer icon.
- Next test: the first notarized release on a Mac that never had a chalk build.
- A separate bundle identifier for the Mac app moves its storage, so the user signs in again and the page loses its stored identity. The owner decides this with the signing in slice 138-9b.
- The notification settings of the Mac app show "this browser cannot receive push." The text is true, but it names a browser. Slice 138-8 words it for the app.

Update of 3 December 2026: slice 138-9b made a Developer ID signed build. The owner can install it in `/Applications` and test the banner icon with it. The test is not done. See the open items above.

## Slice 138-6

Status: built. The owner checked it in the running app on 3 December 2026.
The build was the Debug build from Xcode on macOS 26, with the ngrok dev server and a helper bot user that mentions the owner.
The page needed no change.

Why. The page counts the items that need the user, and it calls `navigator.setAppBadge` and `navigator.clearAppBadge` if they exist.
The web view of macOS has neither (checklist item 16), so the app must supply them.
The Electron tray has no unread mark, so the menu bar count is new on the Mac.

What the page sends. The badge effect in `web/src/components/App.tsx` computes the count with `web/src/notify/badge.ts`.
The count has these parts:

- Unread direct messages
- Channels with a mention
- Unread threads where the user takes part
- Open friend requests
- Fired reminders

Plain channel messages without a mention do not count.
The effect sends 0 while the privacy screen is on.

Design, all in Swift in `ios/chalkMac/MacBadge.swift`:

- `MacBadge` is the shared count of the page. The value -1 means a badge without a number, as the Badging API says for `setAppBadge()` with no argument. `label(_:)` gives nil for 0, "•" for -1, and the number otherwise. `set(_:)` sets the count and `NSApp.dockTile.badgeLabel`.
- `MacBadge.script` is a script that runs at document start in the main frame, in the page world. It adds `navigator.setAppBadge` and `navigator.clearAppBadge`, and the page cannot write or configure them. Each one sends `{op: "badge", count}` to the `chalkBadge` handler. A value that is not a number, or not above 0, gives 0. A fraction rounds down. The maximum is 999999.
- `BadgeBridge` is the `chalkBadge` reply handler. It answers only the main frame of the server origin. It refuses every other sender and every other request.
- `MacWebView` registers the handler and the script.
- `MenuBarLabel` in `chalkMacApp.swift` is the label of the menu bar item. It shows the chalk icon alone, or the icon with the count next to it.

Tests: the suite `MacBadgeTests` in `ios/chalkMacTests/MacShellTests.swift` has 5 tests. The tests cover:

- The page sets and clears the count: 3, no argument gives -1, 0, "x" gives 0, 2.7 gives 2, and a clear gives 0.
- The page cannot replace the functions.
- Another origin sets no count.
- The labels.
- The Dock shows the count.

On the Mac the macOS suite passed 82 tests in 13 suites.

The owner checked this on 3 December 2026: after a mention in another channel, the Dock badge and the menu bar count showed 1. Both cleared when the owner opened that channel.

Not checked:

- The privacy screen clears both marks. The code shows that the page sends 0.
- A badge without a number.

## Slice 138-9a

Status: built. Checked on the Mac build host on 3 December 2026. No run on GitHub exists yet.

Decision. The owner split slice 138-9 on 3 December 2026.
Slice 138-9a is the build and the packaging in CI, with no Apple signature.
Slice 138-9b is the Developer ID signature, notarization with `notarytool`, stapling, and the release secrets.
Slice 138-9b waits for two things from the owner.
The Developer ID Application certificate does not exist.
On 3 December 2026 the keychain of the Mac build host held only an Apple Development identity.
The owner must also create an App Store Connect API key.

Design:

- `tools/macos-native-package.sh <version> <chalkMac.app> <out-dir>` copies the app to `chalk.app` with `ditto`. It stops with exit code 1 unless `Contents/MacOS/chalk` is executable, the executable has an arm64 slice and an x86_64 slice (`lipo`), `CFBundleShortVersionString` equals the version, and `codesign --verify --deep --strict` passes. Exit code 2 is a usage error.
- The script zips the bundle two times with `ditto -c -k --keepParent`, as `chalk-desktop-<version>-macos-arm64.zip` and `chalk-desktop-<version>-macos-x64.zip`. The app is universal, so both archives hold the same `chalk.app`. The Electron updater unpacks with `ditto` and needs `chalk.app/Contents/MacOS/chalk`.
- The job `native-macos` in `.github/workflows/release.yml` has `needs: changes` and the same gate as the Electron `desktop` job. It runs on `macos-latest`. It selects Xcode 27 and fails if the runner image has none.
- The job runs `xcodebuild build` for the scheme `chalkMac`, Release, `generic/platform=macOS`, with `ARCHS` "arm64 x86_64" and `ONLY_ACTIVE_ARCH=NO`. `MARKETING_VERSION` is the tag without the `v`. `CURRENT_PROJECT_VERSION` is 1. The signing flags give an ad-hoc signature.
- The job runs the package script and uploads the artifact `native-macos` with a retention of 7 days.
- The `release` job does not wait for `native-macos`.
- `tools/desktop-changed.sh` also compares `ios/chalkMac/` and `ios/Shared/`. The design accepts one consequence: a change in `ios/Shared/` that only the iOS app needs also rebuilds the Electron apps. A change of the project settings alone needs `force_desktop`.
- The change set has no CHANGELOG bullet, because the job publishes nothing.

The artifact name. The `release` job downloads every `desktop-*` artifact into the release and into `SHA256SUMS.desktop`.
The native archives carry the Electron names, so an artifact with a `desktop-*` name would start the swap too soon.
The name `native-macos` keeps them out until slice 138-11a.

The check. On 3 December 2026 the developer ran the command line of the job on the Mac build host.
The host had Xcode on macOS 26, and the version was 0.15.0:

- `xcodebuild` reported BUILD SUCCEEDED.
- The two zips are 825 KB each.
- After `ditto -x -k`, as the updater unpacks, the zip holds `chalk.app`. The executable has x86_64 and arm64. The signature is ad-hoc with the hardened runtime flag.
- The script with the version 0.15.1 stopped with exit code 1 and the message "the bundle has version 0.15.0, not 0.15.1".

Not checked:

- A run of the job on GitHub. It runs only on a `v*` tag, or on a dispatch at a tag.
- Xcode 27 on the runner image.

## Slice 138-9b

Status: built. The owner ran its command lines on the Mac on 3 December 2026, and they passed. No run of the job on GitHub exists yet.

Design:

- The job `native-macos` has the job variable `SIGNED`. It is `true` when the secret `MACOS_DEVID_P12_B64` is set. Without the secrets, for example in a fork, the job builds the ad-hoc app of slice 138-9a.
- A step imports the `.p12` file into a keychain for this job only. The keychain has a random password, it is unlocked, it has a partition list for `codesign`, and it is in the search list.
- The build signs with "Developer ID Application", manual style, and the team. The flag `OTHER_CODE_SIGN_FLAGS` adds `--timestamp` and the job keychain.
- The build sets `CODE_SIGN_INJECT_BASE_ENTITLEMENTS=NO`. Xcode adds the entitlement `com.apple.security.get-task-allow` by default, and the Release build of slice 138-9a had it. Notarization refuses that entitlement.
- A step decodes the `.p8` file and runs `tools/macos-notarize.sh <app>`. The script reads `NOTARY_KEY` (the path of the `.p8` file), `NOTARY_KEY_ID`, and `NOTARY_ISSUER_ID`.
- The script checks the variables and that the key file is readable. It zips the app with `ditto` and runs `notarytool submit --wait --timeout 45m` with JSON output. It prints the id and the status.
- If the status is not `Accepted`, the script prints the log of Apple and exits with code 1. Otherwise it runs `stapler staple` and `stapler validate`.
- The package step sets `NOTARIZED=1`. `tools/macos-native-package.sh` then also requires a valid stapled ticket (`stapler validate`), a Gatekeeper accept (`spctl --assess --type execute`), and no `get-task-allow` entitlement.
- A last step runs always. It deletes the keychain and the key files.
- The archives stay the workflow artifact `native-macos` until slice 138-11a. The change set has no CHANGELOG bullet, because nothing is published.

The check. On 3 December 2026 the owner ran the same command lines in Terminal on the Mac, and the version was 0.15.0:

- The Developer ID signed universal build succeeded.
- Apple accepted the notarization. `stapler staple` and `stapler validate` passed.
- The strict packaging made two archives of 839 KB each.
- The developer then read the app over SSH. The signature has the team identifier, the hardened runtime, and a secure timestamp. `spctl` says "accepted, source=Notarized Developer ID".
- A missing key file now stops the script with its own message. Before, the script said that Apple did not accept the app.

Setup notes:

- The first import of the certificate in the Keychain Access interface failed with error -25294 (`errSecNoSuchKeychain`). An import into the login keychain worked.
- A Development signed build can create the WebKit item "chalk WebCrypto Master Key" in the login keychain. Then the first start of a Developer ID signed build on that Mac shows a keychain access dialog once. This is expected (the finding of slice 138-1). On a user's Mac, the first native app creates the key, and all later Developer ID builds share the same signing identity.
- In a Terminal whose active developer directory is the Command Line Tools, `xcodebuild`, `notarytool`, and `stapler` need `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.

Not checked:

- A run of the job on GitHub. It runs only on a `v*` tag.
- Xcode 27 on the runner image.
- The keychain steps on a runner.
- The banner icon of slice 138-5 with the first notarized release in `/Applications` on a Mac that never had the broken icons.

## Slice 138-10a

Status: built. The macOS suite passed 95 tests in 18 suites, in two runs. The desktop suite passed 64 tests. The slice has no menu, no timer, and no dialog, so a user sees no change.

Decisions of the owner on 3 December 2026:

- Slice 138-10 is split. Slice 138-10a is the core, with no interface. Slice 138-10b is the rest (see the row in "Slices").
- If the folder of the app is not writable, the Mac app offers the download. The Electron app then installs into a versions folder of the user. The Mac app does not port that fallback.

Design. `ios/chalkMac/MacUpdate.swift` ports `desktop/src/update.ts` and `desktop/src/selfupdate/` (`verify.ts`, `updater.ts`):

- `UpdateVersion` reads `v1.2.3`, `1.2.3`, and `1.2.3-rc1`. `isNewer` compares the numbers only. A prerelease current version is older than its release. `shouldOffer` is true for a newer version that is not the version the user rolled back from.
- `ReleaseCheck` holds the URLs of `releases/latest` and of the release downloads. It holds the limits: 600 MiB for the archive, 64 KiB for the table, and 256 bytes for the signature. It also holds the pinned key `releaseKeyHex`, which equals `RELEASE_PUBLIC_KEY_HEX` in `desktop/src/selfupdate/key.ts`.
- `parseLatest` refuses a draft, a prerelease, a tag that is not a version, and a page that is not an https page on `github.com`.
- `parseSums` applies the `sha256sum` line rule of `verify.ts`. One bad line, or a name that comes twice, refuses the whole table.
- `verifySums` checks the Ed25519 signature with CryptoKit over the exact bytes of `SHA256SUMS.desktop`, then reads the table.
- `expectedArchive` gives `chalk-desktop-<version>-macos-<arm64|x64>.zip`, and `sha256Hex` reads the file in parts.
- `BundleLayout` names `chalk.app`, `chalk.app.next` with its version in `.chalk-next`, `chalk.app.old`, and `chalk.app.rejected`. `activate` and `rollback` make two moves each, and each undoes its first move if the second fails. `cleanup` removes the rejected app, the `.partial-*` and `.download-*` files, and a prepared update that is not newer. It keeps `chalk.app.old`.
- `SigningCheck.signed` needs a valid signature that is anchored at Apple (the requirement `anchor apple generic`, with strict validation, all architectures, and nested code). It also needs the team identifier from the signing information to equal the team. The team identifier is part of the signed code directory. A first version compared the OU field of the certificate. Apple apps do not carry the team there, so the developer changed it.
- `MacUpdater.forRunningApp` needs a team. A build without a team, such as an ad-hoc or Debug build, does not update itself. `refusal` needs the bundle name `chalk.app` and a writable folder.
- `prepare` verifies the table and its signature first. Then it downloads the archive, checks the size limit and the SHA-256 against the table, and unpacks with `ditto -x -k` into `.partial-<version>`. It checks the executable and `CFBundleShortVersionString`, then the team. Last, it moves the bundle to `chalk.app.next` and writes the marker.

Differences from the Electron updater:

- The client reads only `SHA256SUMS.desktop.ed25519`. It does not read the `.next` signature file. Electron does the same.
- There is no automatic rollback after a failed start. Electron has none. In the Mac app, a rollback is a menu item of slice 138-10b.
- The check for the same team is new in slice 138-10. Phase 105 does not name it (see "Signing, release, and update").

Tests:

- `ios/chalkMacTests/MacUpdateTests.swift` tests the version rules, the rejected version, the release answer, the sums rule, and the archive names.
- It tests the openssl interop vector and the pinned key vector from `desktop/src/selfupdate/verify.test.ts`.
- It tests `activate`, `rollback`, and `cleanup`.
- It tests `prepare` end to end with a stub URL protocol and a release signed with a fresh key. The cases are a good release, a changed archive, another team, and another version in the archive.
- The `prepare` test also shows that a bad signature stops before the archive download. A separate test shows that a bundle with another name does not update.
- It tests the team check against FileMerge from Xcode, and that the ad-hoc test host has no team.
- `desktop/src/selfupdate/key-macos.test.ts` reads `MacUpdate.swift` and fails when its `releaseKeyHex` differs from `RELEASE_PUBLIC_KEY_HEX`.

Known limit: the 600 MiB limit applies after the download, so it does not stop a large transfer. The SHA-256 against the signed table still decides what is installed. The risk is disk use, not a wrong app. Slice 138-10b can cap the transfer when it adds the download progress.

The `prepare` test uses a stub for the team check, so no test checks a real update from one Developer ID signed build to another. The on-device check of slice 138-10b covered it.

## Slice 138-10b

Status: built. The macOS suite passed 100 tests in 20 suites. The owner checked an update, a rollback, and the keychain on the Mac on 3 December 2026.

Design. `ios/chalkMac/MacUpdateController.swift` adds the timer, the menu entries, and the dialogs on top of `MacUpdate.swift`:

- `UpdateDecision.decide` is a pure function. If no release is newer, or the newer release is the skipped version, it gives `none`, or `upToDate` for a manual check. If a release is newer, it gives `prepare` when the app can update itself, and `offerDownload` when it cannot. The flag `announce` is true once for each version, and always for a manual check. The rules match `announceUpdate` and `manualCheck` in `desktop/src/main.ts`.
- `MacUpdateController` is `@Observable` and shared. `start()` runs only for an installed `chalk.app` with a team (`MacUpdater.forRunningApp`). It cleans up, and it picks up a prepared update of an earlier run, so a download survives a quit. It checks 20 s after the start and every 24 h. The delegate `MacAppDelegate` calls it at launch, and not in the test host.
- `check(manual:)` acts on the decision. If `prepare` fails, the app offers the download.
- `restartToUpdate` calls `BundleLayout.activate`, starts the new app with `open -n`, and quits. If this fails, a dialog names the two paths.
- `rollBack` asks for a confirmation first. Then it stores the running version as skipped and as notified, calls `BundleLayout.rollback`, starts the old app with `open -n`, and quits.
- `openDownload` opens the release page.
- The texts of the dialogs follow the Electron ones. `describe()` gives each `UpdateError` in the words of a dialog.
- The settings keys are `updateNotifiedVersion` and `updateSkippedVersion`. They use `UserDefaults` through `SettingsStore`.

Menu entries. `UpdateMenuItems` shows one of three entries:

1. "Restart to Update to *X*", when an update is prepared.
2. "Update to *X*…", when only a download is possible.
3. "Check for Updates…", otherwise. It is unavailable when the app does not check.

It also shows "Roll Back to the Previous Version…" when `chalk.app.old` exists. The entries are in the chalk menu, after About, and in the menu bar item (`chalkMacApp.swift`).

Tests in `ios/chalkMacTests/MacUpdateTests.swift`:

- `UpdateDecisionTests` has three tests for the rules above.
- `UpdateMenuTests` has two tests. The chalk menu has "Check for Updates…", and the test host does not check.

Check on the Mac on 3 December 2026. The owner built two Developer ID signed Release builds (0.14.1 and 0.14.2, arm64) in `~/chalk-update-test`. Version 0.14.2 was prepared as `chalk.app.next` with its marker, which is the state that slice 138-10a leaves after a download.

- Update. The menu bar item and the chalk menu showed "Restart to Update to 0.14.2". The click swapped the bundles, quit, and started 0.14.2.
- Roll back. Version 0.14.1 started, removed the rejected 0.14.2 at its start, and stored 0.14.2 as skipped.
- Keychain. Each build showed the dialog for "chalk WebCrypto Master Key", and the owner chose Allow (one time). Then the owner chose Always Allow on 0.14.2. The rollback started 0.14.1, a different build with the same designated requirement, and no dialog showed.

The keychain question is answered. The designated requirement of both builds is the same, and it holds no version: `anchor apple generic`, the identifier `at.73c.chalk`, the Developer ID fields, and the team. For this reason, an update of the Developer ID app does not ask again after one Always Allow.

The dialog on the owner's Mac comes from the keychain item that the Development signed Debug build created. On a user's Mac, the first native app creates the item itself. WebKit keeps a WebCrypto master key for each app in the login keychain, and it encrypts the stored `CryptoKey` objects with it. The identity keys of chalk in IndexedDB are such objects. If the item is deleted, the stored keys are unreadable.

The developer removed the skipped-version setting of this test from the settings of the owner afterwards.

Not checked:

- A real update from a GitHub release. It needs a published release with native archives (slice 138-11a).
- The download offer for a folder without write access.
- The daily timer.

No CHANGELOG entry exists for slices before 138-11a, because the Mac app had not shipped. Slice 138-11a added the first two entries.

## Slice 138-11a

Slice 138-11a is built. It ships with the next release. It changes words and the release workflow. It also has two additions in Swift (see "Code additions"). The rehearsal on the Mac ran on 3 December 2026 (see "Rehearsal of 3 December 2026").

### Decisions from the owner (3 December 2026)

- macOS 26 is the minimum. The owner knows that every Mac user of the server runs macOS 26, so there is no gate release. The risk in "Slice 138-11 in detail" stays: on a Mac below macOS 26, the old updater swaps, and the new app does not start. The owner accepted it.
- The CHANGELOG and the release notes announce the new sign-in again, with no extra verification. The text does not promise anything about the encryption phrase. The owner's switch suggests that the identity comes back with the sign-in, and nobody verified it separately.

### Workflow changes (`release.yml`)

- The `desktop` job no longer builds macOS. The matrix entry and the macOS archive step are gone.
- The `native-macos` job uploads its archives as the artifact `desktop-macos`, with a retention of 1 day. The release job collects them with the other desktop archives, so they go into the release and into `SHA256SUMS.desktop`.
- The archives keep the names of the Electron macOS archives and hold `chalk.app/Contents/MacOS/chalk`. An installed Electron app on macOS updates to the native app through its own updater, and the same signed table and key verify it.
- The release job needs `native-macos`.
- The latest mark needs both desktop jobs to succeed, or both to be skipped.
- The release body says that the macOS app is native, signed with Developer ID, and notarized. It also says that the app needs macOS 26 and opens normally. When the app replaces the Electron app, a user signs in once again.
- The release body also says that on a Mac below macOS 26 the update leaves an app that does not start. The user renames `chalk.app.old` back to `chalk.app`.

### Parity review

| Item | State |
|---|---|
| Window position | Built. The owner checked it. |
| Close hides the window, and calls and messages continue | Built. The owner checked it. |
| Menu bar item (Open chalk, Switch Server…, update entries, Quit chalk) | Built. The owner checked it. |
| Dock click shows the window | Built. The owner checked it. |
| View menu (Reload Page, Actual Size, Zoom In, Zoom Out), zoom saved | Built. The owner checked it. |
| Spelling and Grammar, on by default | Built. The owner checked it. |
| Print | Built. The owner checked it in the running app. |
| Idle and screen-lock away detection | Built. The owner checked it. |
| Notification Center banners, and a click opens the channel | Built. The owner checked it. The banner icon is open (see "Gaps"). |
| Dock badge, and a count next to the menu bar icon | Built. The owner checked it. |
| Downloads to the Downloads folder | Built. The owner checked it. |
| File upload | Built. The owner checked it. |
| External links open in the default browser | Built. The owner checked it. |
| Camera, microphone, and screen share | Built. The owner checked it. |
| Server list, with Command-Shift-S or the menu | Built. The owner checked it. |
| Self-update (daily check, background preparation, Restart to Update, Roll Back to the Previous Version…, release key, same-team Developer ID check before the swap) | Built. The owner checked an update and a rollback. A release update is open. |
| Page recovery after repeated crashes | Built. |

The owner built and checked the features in the running app from 1 December 2026 to 3 December 2026.

### Gaps against Electron on macOS

- The app has no switch that turns off close to tray. On the Mac, a close that keeps the app running is standard.
- The app has no switch that turns off the daily update check. Electron had both switches on its server picker page.
- The app has no `--server` launch argument.
- Passkeys do not work in the app. The page says so, and the user must use a browser.
- The banner icon question stays open. The banner shows a generic icon on the development Mac of the owner. The next test is the first notarized release on a clean Mac.
- If the folder of the app is not writable, the app offers the download and does not install.

### Release notes text, in short

- The macOS app is native, signed with Developer ID, and notarized.
- It needs macOS 26 and opens normally.
- When it replaces the Electron app, the user signs in once again with a password and an authenticator code.
- macOS asks again for camera, microphone, and notifications.
- Local settings of that device start fresh, and so do the pinned contact identities.
- The servers of the Electron app come along.
- Roll Back to the Previous Version… returns to the Electron app once.

### Code additions

- `ios/chalkMac/ElectronMigration.swift` is new. It reads the Electron `desktop.json`. `servers(fromConfig:)` returns the server that Electron opened last first, then the others, each through `ServerAddress.normalize`.
- `importServers(into:config:)` runs once, with the settings key `electronServersImported`. It runs only when the native app has no server list. It runs at the first start, before the app model reads the list, in `chalkMacApp.init`. The test host does not run it.
- `isElectron(_:)` checks that `CFBundleIdentifier` is `org.chalk.desktop`.
- `skip(_:config:)` writes `skippedVersion` and `notifiedVersion` into `desktop.json` and keeps every other key.
- `rollBack` in `MacUpdateController.swift` first writes the native version as skipped, if `chalk.app.old` is the Electron app. Electron then does not offer that version again.
- `ElectronMigrationTests` has 4 tests in `ios/chalkMacTests/MacUpdateTests.swift`. On the Mac the macOS suite passed 104 tests in 21 suites.

### Rehearsal of 3 December 2026

The rehearsal ran on the Mac of the owner, before the tag.

- Setup: a throwaway Ed25519 key, and a Developer ID signed native 0.15.0 (universal), packed with `tools/macos-native-package.sh`. `SHA256SUMS.desktop` came from `shasum -a 256`, and `openssl pkeyutl -sign -rawin` signed it, which is the command of the release job. A `latest` answer for v0.15.0 and all files came from 127.0.0.1:8765.
- A copy of the installed Electron app 0.12.4 ran from `~/chalk-rehearsal`, with `--insecure --update-api --update-base --update-key` (the test hooks of phase 105-2). The real `/Applications/chalk.app` stayed unchanged.
- Result, every step as planned: Electron got `latest`, the table, the signature, and the arm64 zip, and checked them. It showed "chalk 0.15.0 is ready to install".
- Restart now swapped the bundles and started the native 0.15.0. It opened the server of the owner and the user was signed in. The native settings already had a server list from earlier runs, so the import did not run.
- Roll Back to the Previous Version… in the native app started Electron 0.12.4 again. Electron removed the rejected native bundle at its start. `desktop.json` held `skippedVersion` 0.15.0, with the server and `last` unchanged.
- The rehearsal copy shares `desktop.json` with the real app. Afterwards the developer removed the skip from the real file and restored its `notifiedVersion`.

### Not checked

- The first GitHub run of `native-macos` with signing and notarization.
- A real update of the native app from a release. The rehearsal used a local feed.
- Item 17: a `/Applications` folder that is not writable. The folder of the owner is writable.
- The server import on a Mac whose native settings are empty. Tests cover it.
- macOS below 26. The owner accepted this.

### First release

The release v0.14.2 (tag pushed 3 December 2026) published the server image, the `chalkctl` binaries, and the Electron apps for Windows and Linux.
It did not publish the native Mac app.
The job `native-macos` failed at its first step, for two causes:

- The runner label `macos-latest` is macOS 26 without Xcode 27, and the project file needs Xcode 27.
- Under `set -euo pipefail`, the failed `ls` in the Xcode step ended the script inside the variable assignment. The step exited with no error message and no list of installed Xcode versions.

The release job needs both desktop jobs for the latest mark, so v0.14.2 got no latest mark.
Installed desktop apps were not offered it.
Mac users stayed on the Electron app, and nothing broke.

The fix is in `release.yml` and `ci.yml`:

- The job `native-macos` and the job `ios` run on the label `xcode-27`. GitHub has Xcode 27 only on the image of this label (macOS 27, Apple Silicon).
- The Xcode step has `|| true` on the assignment and on the listing, so the error message and the list show.

The workflow runs from the tag, so a re-run of v0.14.2 would read the old workflow.
A moved tag would sign the published server image again.
The switch to the native Mac app therefore comes with v0.14.3.

## Tried: 138-12 compact title bar (stopped)

The owner tried slice 138-12 on 9 December 2026 and stopped it.
Nothing was built, and the app code is unchanged.
All test lines were local to the test builds and are removed.
The copy on the Mac build host matches the repository.
The macOS app keeps its normal title bar.

### Goal

The goal was the compact title bar of the Windows app for the Mac app.
The Windows app has it since slices 151-13, 151-13b, and 151-14, and it is on by default there (see PHASE-151-WINDOWS.md).
The owner decided three points for the Mac:

- Keep the native traffic lights at the top left.
- Use a transparent title bar, with the chalk header beside the traffic lights.
- Turn it on by default, with the same check box to turn it off.

### Why it needs care

WKWebView does not support the CSS `app-region`.
The page cannot mark a drag area the way WebView2 does.

### Measurements

The measurements ran on the Mac (macOS 27.2.1) in Debug test builds with their own bundle identifiers on 9 December 2026.

1. The SwiftUI `Window` scene already sets `.fullSizeContentView`.
   `MainWindow.adopt` set `titlebarAppearsTransparent` and `titleVisibility = .hidden` on the window after a short delay.
   Both stayed set, and the title text disappeared.
2. The page still started below a band of 32 px, because SwiftUI keeps its content in the safe area.
   `.ignoresSafeArea(.container, edges: .top)` on the web view moved the web view to the top of the window.
   Its frame went from 0,0 to the full size of the window, and a red `underPageBackgroundColor` filled the band.
3. WebKit still placed the page 32 px down.
   The public `obscuredContentInsets` stayed at zero, and setting it changed nothing.
   An override of `safeAreaInsets` in a WKWebView subclass changed nothing.
   The remaining cause is the automatic content inset of WebKit.
   Only a private property, `_automaticallyAdjustsContentInsets`, turns it off, and that test never ran.
   A shipping fix that depends on private WebKit API can break with a macOS update.
4. Not measured: if a click in the strip of 32 px reaches the web view, or the title bar view takes it.
   An early test with the plain system title bar is not valid evidence.

### Decision

The owner stopped the slice and did not implement it now.

### Open

- Launch crash of Debug builds. Debug builds with an ad-hoc signature crashed at launch from the second start on under the same bundle identifier.
  The crash is in `MacUpdateController.start()`: `EXC_BAD_ACCESS` in the Observation access of `MacUpdateController.updater`, called from `MacAppDelegate.applicationDidFinishLaunching`.
  The unchanged code of the repository crashed the same way.
  A first start under a new bundle identifier did not crash.
  The cause is unknown.
  Unknown: if a release build is affected. The installed app of the owner ran.
  This is a record, not a fix.

### If a later try comes

Two questions are open:

- The automatic content inset: a public way to turn it off, or acceptance of the private property.
- The click behavior of the strip of 32 px.

## Paperwork

- `docs/phases/PHASE-138-MACOS.md`: this file. It stays current as slices land.
- `docs/phase-log.md`: an index row for 138, marked in progress.
- `docs/tags.md`: the `#macos` line. Slice 138-5 appended 138 to `#notify`, and slice 138-6 added `MacBadge.swift` to its paths. Append 138 to `#presence` and `#push` as those slices land. Slice 138-10b added `MacUpdateController.swift` to `#selfupdate`.
- `docs/threat-model.md`: a section for the macOS shell beside the iOS section. It also records the loss of the server pin and the verification records in the swap. Slice 138-10a added one line to the update channel section.
- `docs/open-items.md`: a 138 entry, and changes to the phase 104 entry in 138-11a.
- `docs/phases/PHASE-144-VERSIONING.md`: a macOS row, and the change that 138-9a made to `tools/desktop-changed.sh`.
- `CHANGELOG.md`: the first bullet lands in 138-11a, when a user can download the app.
- `README.md` and `docs/browser-support.md`: the desktop app sections, in 138-11a.
- `PHASE-104-DESKTOP.md` and `PHASE-105-SELFUPDATE.md`: corrected in 138-11a and 138-11b, so that no plan contradicts the code.

## Verification

For each slice:

1. On the development machine, run the full chain: `go build ./... && go vet ./...`, `gofmt -l .`, `go test ./...`, and in `web/` `npx tsc --noEmit`, `node test.mjs`, `node build.mjs`. In `desktop/`, run `npm test` when the slice changes that directory.
2. Page-side changes get tests in the existing files: `web/src/presence/desktop-idle.test.ts`, `web/src/notify/ios-push.test.ts`, `web/src/notify/push.test.ts`, and a test for each shim.
3. On the Mac, run `xcodebuild test` for the `chalkMac` scheme (from 138-2a) and for the `chalk` scheme. The second run proves that the file move did not break the iOS app.
4. The owner runs the manual checklist of the slice in the built app, and this file records the result.
5. For 138-9a, a workflow run at a tag must produce the two archives. For 138-9b, a workflow run must produce the notarized archives. For 138-10b, one real update ran on the Mac from a prepared `chalk.app.next`. A run against a local feed or a release is open (see "Slice 138-10b").
6. For 138-11a, the rehearsal of the swap runs on the Mac before the tag (see "Slice 138-11 in detail").
