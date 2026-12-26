# Phase 151 — windows: a native app replaces the Electron build on Windows

A plan for a native Windows app, written in C# on .NET 10, that wraps the chalk web page in WebView2.
It replaces the Electron build (phase 104) on Windows only.
Phase 138 ([PHASE-138-MACOS.md](PHASE-138-MACOS.md)) did the same for macOS, and this phase follows its design.

**Status: in progress. Slices 151-1, 151-2, 151-3, 151-3b, 151-4, 151-4b, 151-5, 151-6, 151-6b, 151-6c, 151-6d, 151-6e, 151-7, 151-8, 151-9, 151-10, 151-11, 151-12, 151-13, 151-13b, 151-14, and 151-15 are built. Version v0.15.0 shipped the native app on 8 December 2026. The rehearsal of the update paths is open.**
One item of the manual checklist of 151-1 is open: a redirect away from the server. The ten app slices build in a Windows 11 ARM64 virtual machine. The tests pass: 90 at 151-6d, 125 at 151-8, and 128 at 151-10, and 138 at 151-4b (8 December 2026). A full signup of a new account ran in the app against a local chalkd. An automated probe checked the bridge, the permissions, and page recovery in slice 151-2. A call with a second account ran in an automated probe (see "Result of 151-2"). Automated probes signed in the existing Windows test account with a password and a TOTP code several times on 8 December 2026. Passkeys are deferred. The owner checked slice 151-3 by hand on 8 December 2026, and a probe closed the last open check (see "Result of 151-3"). The owner checked the server screen of slice 151-3b and accepted it. Slice 151-5 has two checks open by hand (see "Result of 151-5"). Slice 151-4 has three signals not measured on real hardware (see "Result of 151-4"). Slice 151-6b has one check open: the frame rate that a peer receives (see "Result of 151-6b"). The owner checked the frame of slice 151-6c by hand (see "Result of 151-6c"). The owner checked slice 151-6d with a camera tile and a screen share tile (see "Result of 151-6d"). Slice 151-7 ran in the virtual machine, and the job `native-windows` ran on GitHub for the release v0.15.0 (see "Result of 151-7"). Slices 151-8 and 151-9 ran in the virtual machine (see "Result of 151-8" and "Result of 151-9"). Slice 151-10 closed three gaps found by a parity review (see "Result of 151-10"). The rehearsal of the update paths is open (see "Open: rehearsal"). Slice 151-4b measured the sound devices in the virtual machine, and the checks on real hardware are open (see "Result of 151-4b"). Slice 151-11 removed the `win32` code from `desktop/` (see "Result of 151-11"). Slice 151-12 gave the title bar the colors of the theme, and it is not measured on Windows 10 or on real hardware (see "Result of 151-12"). Slices 151-13 and 151-13b added an opt-in compact title bar. They ran in the virtual machine, and the owner accepted them (see "Result of 151-13"). Slice 151-14 made the compact title bar the default, and it ran in the virtual machine (see "Result of 151-14"). Slice 151-15 made the window buttons narrower and gave the compact header the normal header height (see "Result of 151-15").
**Tag:** `#windows` → `tools/where.sh -g windows` (this file and `windows/`).

Decisions from the owner:

- Language and window: C# on .NET 10 with WinForms and WebView2.
- Toasts and the taskbar badge: the built-in Windows Runtime APIs, through the target framework `net10.0-windows10.0.26100.0`. No toast package.
- Ed25519 for the update signature: a verifier that the project writes. No package.
- Tests: a console runner that the project writes. No test framework.
- The only new dependency is the NuGet package `Microsoft.Web.WebView2`, pinned at 1.0.4370.26. Slice 128-6 moved the pin to 1.0.4443.33 (see PHASE-128-TOOLCHAIN.md).

---

## Problem

The Windows desktop app is an Electron shell (phase 104, [PHASE-104-DESKTOP.md](PHASE-104-DESKTOP.md)).
The Electron build for `win32-arm64` is 221.2 MB, because it carries its own Chromium.
Phase 138 replaced Electron on macOS with a native shell around the web view of the system.
The owner wants the same on Windows.
`PHASE-138-MACOS.md` said that Electron stays for Windows and Linux, and this phase changes that decision for Windows only.

The design follows the Mac app: the shell loads the page of the home server and bundles no part of chalk.
WebView2 is Chromium, so the WebKit gaps that phase 138 measured are not expected on Windows.
Slice 151-1 measures this before other code is written.

The phase number is 151.
The index in `docs/phase-log.md` ended at 150, and no row at or above 130 is "planned, not started".

## Main risk

WebView2 uses the Chromium engine.
Sign-in, passkeys through Windows Hello, calls, and screen share are expected to work.
This is a design assumption, not a measurement.
Slice 151-1 checks each item on Windows before slice 151-2 starts.

Stop rule: if sign-in or calls fail in WebView2, the phase stops and Electron stays on Windows.

## Design

### Project layout

- `windows/chalk/chalk.csproj` is the WinForms app. `OutputType` is `WinExe` and `AssemblyName` is `chalk`, so the executable is `chalk.exe`.
- `windows/chalk.Tests/chalk.Tests.csproj` is a console project. It references the app project and runs all tests with `dotnet run`.
- `windows/Directory.Build.targets` removes the WPF assembly of the WebView2 package before reference resolution. That assembly pulls `WindowsBase` 5.0.0.0, and the build then fails with warning MSB3277 in a WinForms project.
- `windows/.gitignore` lists `bin/`, `obj/`, `.vs/`, `*.user`, and `publish/`. The `/bin/` rule in the root file does not cover these directories.
- `windows/chalk/chalk.ico` is a copy of `desktop/icons/icon.ico`.
- `windows/chalk/Bridge/*.js` holds the page scripts from slice 151-2. They are embedded as resources.

The csproj builds the app as a self-contained, single-file, compressed executable for `win-x64` and `win-arm64`.
A Release build drops the `.pdb` file and the XML documentation files of the WebView2 package.
WinForms does not support trimming, so the size is what the measurement in "Result of 151-1" shows.
Each release sets the version with `-p:Version=<tag without v>`.
A local build reports `0.0.0-dev`.

The test project has no framework.
`Runner.cs` finds each method with the `[Test]` attribute, runs it, and prints `ok` or `FAIL`.
Its summary lines start with `# tests`, `# pass`, `# fail`, and `# duration_ms`.
The exit status is 1 if a test fails or if no test ran.

The code of slice 151-1 ports these Swift files from `ios/Shared/`:

| C# file | Swift file |
| --- | --- |
| `windows/chalk/ServerAddress.cs` | `ServerAddress.swift` |
| `windows/chalk/ServerProbe.cs` | `ServerProbe.swift` |
| `windows/chalk/ServerList.cs` | `ServerList.swift` |
| `windows/chalk/AppModel.cs` | `AppModel.swift` |

The other files are new: `Program.cs`, `Settings.cs`, `ShellContext.cs`, `ServerForm.cs`, and `MainForm.cs`.
The server screen uses the same lowercase texts as the Mac app.

Rules that the port keeps:

- The server address is https only. A Debug build also accepts plain http to `localhost`, `127.0.0.1`, and `::1`. `normalize` returns the origin with a trailing slash.
- The list holds at most 20 servers, most recent first. The app starts without the server screen only when the list has exactly one entry.
- The probe asks `GET <server>/api/auth/config`. It sends no cookie, follows no redirect, waits 10 s to connect and 15 s in total, and reads at most 64 KiB.
- The probe returns one of five answers: chalk, not chalk, redirected, unavailable, and unreachable.
- A late answer does not change the state. `AppModel` counts each try, and it ignores an answer that belongs to an older try.
- A check of the open server closes it only on a definite "not chalk" answer. Any other answer leaves the server open, because a network error is not proof that the address is wrong.
- The probe prevents a mistake, such as a typed address that is not a chalk server. It is not a security check. The server pin does that job after the page loads.
- The settings are one JSON object in `%LOCALAPPDATA%\chalk\settings.json`, under the key `servers`. A write goes to a `.tmp` file first and then moves over the real file, so a crash cannot leave a half-written file. An unreadable file counts as empty.
- The WebView2 user data is in `%LOCALAPPDATA%\chalk\WebView2`.
- The app exits when the user closes the last window. A swap between the server screen and the page window does not exit it.
- If the first navigation fails, and the cause is not a cancel, the model returns to the server screen with the `WebErrorStatus` as the reason.
- If the WebView2 runtime is missing, the app shows a message box with the download page and exits.

### Bridge to the page

Slice 151-2 built the part with `chalkShell`. Slice 151-5 built `chalkBadge`. Slice 151-4 built `chalkIdle`.
The Windows app has no `chalkNotify` handler (see "Result of 151-5").
The page contract stays the same as on the Mac, so the web client changes very little.

- The shell injects `window.chalkDesktop` at document creation, in the main frame only: `{shell: "chalk-windows/<version>", platform: "win32", idle: {get, subscribe}}`.
- WebView2 has no message handler that can reply. One script, `bridge.js`, wraps `chrome.webview.postMessage` with request ids. The shell answers with `PostWebMessageAsJson`.
- The handler names and ops are the same as on the Mac:
  - `chalkShell`: `switchServer` and `print`
  - `chalkIdle`: `get`, and the push. The push is the message `{idle: {idleMs, locked}}` with no id, and `bridge.js` hands it to the subscribers of `chalkDesktop.idle`
  - `chalkBadge`: `badge`, with an integer `count`. The value -1 means a dot with no count.
- The shell refuses a message from a subframe or from a different origin, as `ShellBridge.swift` does.
- `web/src/ios-shell.ts` gets the `chalk-windows/` prefix. `nativeShellBridge` then also finds the WebView2 bridge, so the page shows the switch-server item.
- `nativeAppPresent` stays false for Windows, because WebView2 can use passkeys through Windows Hello. Slice 151-1 checks this assumption.

### Native parts

These parts are design. Slices 151-2 to 151-6 build them.

- Link rules: a port of `LinkRule.swift` and `desktop/src/links.ts`, with the same four classes. An in-app link from a child window opens in the main window, as on the Mac.
- Permissions: camera, microphone, `display-capture`, notifications, and clipboard, only for the exact server origin. The rule comes from `desktop/src/permissions.ts`.
- Page recovery: a port of `PageRecovery.swift` on `ProcessFailed`. After three failures in 60 s, the app returns to the server screen.
- Downloads go to the Downloads folder under a free name.
- The app keeps the window size and position between starts. Ctrl+0, Ctrl+plus, and Ctrl+minus set the zoom.
- Tray icon: Open chalk, Switch server, the update entries, and Quit chalk. A close hides the window, as on the Mac. One instance runs, through a named mutex and a pipe that shows the running window.
- Child windows: `NewWindowRequested` opens a second form that shares the WebView2 environment. This covers the call pop-out of phases 104-6 and 104-7.
- Migration: the app reads `servers[].url` and `last` once from `%APPDATA%\chalk-desktop\desktop.json`, as `ElectronMigration.swift` does.

Idle and lock come only from native Windows signals.
The page gets the same `{idleMs, locked}` shape as on the Mac.
The sources are:

- `GetLastInputInfo`, read every 15 s, for the time since the last keyboard or mouse input
- `WTSRegisterSessionNotification`, for lock, unlock, and the changes of a remote desktop session
- `RegisterPowerSettingNotification` with `GUID_SESSION_USER_PRESENCE`, for the presence state that Windows sets
- `RegisterPowerSettingNotification` with `GUID_CONSOLE_DISPLAY_STATE`, for the power state of the monitor
- `SystemEvents.PowerModeChanged`, for suspend and resume

Each event pushes a new state at once.
A lock, a session that is not on the console, or a monitor that is off counts as locked.
"Result of 151-4" records which of these signals fire on the virtual machine and on real hardware.

Sound devices come from Windows Core Audio through `IMMNotificationClient`, with COM interop that the project writes.
This interface reports these events with the device name:

- A device came or went.
- A device changed its state.
- The default device changed, for each flow (capture and render) and each role (console and communications).

The shell pushes these events to the page through `chalkDesktop.audio.subscribe`.
`chalkDesktop.audio.get` returns the current default devices for each flow and role.
The web client gets three changes in slice 151-4b:

- `deviceChangeTick` in `web/src/voice/call.ts` also runs on a native event.
- If the saved mic is the system default and the Windows default changes during a call, the page captures the mic again. Today the page does nothing in this case.
- The mic and output pickers show which device is the Windows default and which is the communications device.

If slice 151-1 shows the phase 122 problem in WebView2 (a new mic works only after a restart), the shell sets `--disable-features=AudioServiceSandbox` through `CoreWebView2EnvironmentOptions.AdditionalBrowserArguments`.
This is the 122-2 fix, and it applies only if the test shows the problem.
The test did not show the problem, and the shell has no such switch (see "Result of 151-4b").
The shell has no fix for a capture that Chromium refuses.
It only gives the page a signal that is more reliable than `devicechange`.

Toasts use `ToastNotificationManager` with the app user model ID `org.chalk.desktop`.
An unpackaged app gets toasts only through a Start menu shortcut with that ID.
The app creates `chalk.lnk` at the first start, with the same code that the updater uses to retarget it.
The page notification comes from the `NotificationReceived` event of WebView2, and not from a script shim.
A toast click shows the window and reports the click to the page, so the `onclick` of the page opens the right chat.

`BadgeUpdateManager` needs package identity, which an unpackaged app does not have.
The shell uses `ITaskbarList3.SetOverlayIcon` with a drawn count, and it shows the count in the tray tooltip.

### Signing, release, and update

- Archive names stay `chalk-desktop-<v>-windows-<x64|arm64>.zip`, with `chalk.exe` at the top of the zip. The Electron updater then installs the native app as an ordinary update. It unpacks to `<root>/chalk-<v>/` and starts `chalk.exe`.
- A new job `native-windows` in `release.yml` runs on `windows-latest`. It builds and tests the app, publishes both architectures, and signs with the secrets `WIN_SIGN_PFX_B64` and `WIN_SIGN_PFX_PASSWORD` and with `signtool`. These secrets did not exist when slice 151-7 was built (see "Result of 151-7"). It then packages through a new script, `tools/windows-native-package.sh`, which follows `tools/macos-native-package.sh`.
- The `release` job needs the new job, and its `DESKTOP` expression gets a third term.
- `tools/desktop-changed.sh` adds `windows/`. `ci.yml` gets a job `windows` that follows the job `ios`.
- Self-update is a port of phase 105 and `MacUpdate.swift`:
  - The same GitHub URLs and limits, and the same check times: 20 s after the start, then every 24 h.
  - `SHA256SUMS.desktop` and the raw 64-byte `.ed25519` signature, checked against the same pinned key.
  - The disk layout of the Electron Windows updater: `<root>/chalk-<v>/`, a `.ready` marker, and cleanup of older versions. The update keeps one older version for rollback.
  - The hand-over retargets `chalk.lnk`, starts the new `chalk.exe`, and then quits.
- If the running exe has an Authenticode signature, the update must have the same signer certificate. This matches the team check on the Mac.
- A test reads `RELEASE_PUBLIC_KEY_HEX` from `desktop/src/selfupdate/key.ts` and compares it with the C# constant, as `key-macos.test.ts` does.
- Before update code or a security claim is written, read `docs/threat-model.md` (update channel) and `docs/open-items.md`.

### Rejected

- WinUI 3, because it adds the Windows App SDK and has no tray API.
- WPF, because it has no tray icon.
- An MSIX package. The updater, the archive names, and the shortcut model all assume an unpackaged exe.
- A WebView2 runtime of one pinned version inside the zip. Windows 11 has the evergreen runtime. If the runtime is missing, the app shows a message with the download link.
- A test framework or a toast package. The owner chose to add no dependency except WebView2.

## Slices

Each slice can be checked on its own.
The CHANGELOG bullet for the native app came with 151-7, because the next release ships the native app (see "Result of 151-7").
Slices 151-6b, 151-6d, and 151-6e change only the web client, so they have a bullet now.

| Slice | Content | Status |
| --- | --- | --- |
| 151-1 | The project, the server screen, a bare WebView2 window, and the measurement. This file, the `#windows` line in `docs/tags.md`, the row in `docs/phase-log.md`, and `windows/.gitignore`. | built, one checklist item open (a redirect) |
| 151-2 | `bridge.js`, the `chalkDesktop` mark, `chalkShell`, the link rules, permissions, page recovery, downloads, window memory, zoom, and the `ios-shell.ts` prefix. | built, checked by an automated probe on 8 December 2026 |
| 151-3 | Tray icon, hide on close, single instance, and the Ctrl+Shift+S shortcut for switch server. | built, checked by an automated probe and by the owner on 8 December 2026, all checks closed |
| 151-3b | The server screen as an HTML page in WebView2, with the design of the Mac server screen. It replaces the WinForms controls of 151-1 and 151-3. | built, checked by an automated probe on 8 December 2026, accepted by the owner |
| 151-4 | Idle and lock through `chalkDesktop.idle`, from the native signals: input time, session lock, user presence, monitor power, and power events. The idle rule is pure logic with its own tests. | built, checked by a probe in the virtual machine, three signals open |
| 151-4b | Sound devices: `IMMNotificationClient`, `chalkDesktop.audio`, and the web client change for the system default mic and the pickers. The `AudioServiceSandbox` switch was planned for the case that 151-1 showed the problem, and the measurement showed that it is not needed. This slice changes `web/src/voice/` and gets web tests for the new tick path. It also took three checks from 151-1: output device, `devicechange`, and the phase 122 mic hot-plug. | built and measured in the virtual machine on 8 December 2026, the checks on real hardware are open |
| 151-5 | Toasts from the `NotificationReceived` event of WebView2, the Start menu shortcut, and the taskbar badge. | built, checked by an automated probe and by the owner on 8 December 2026, two checks open |
| 151-6 | Child windows for the call pop-out, `documentPictureInPicture` switched off in WebView2, and a check of the screen share picker and system audio. | built, checked by a probe and by the owner on 8 December 2026 |
| 151-6b | A web fix found in 151-6. The clock of the camera pump and of the mic gate runs in a worker, because a hidden page throttles window timers. | built, measured, one check open (a peer) |
| 151-6c | A minimal frame for the child window. It has no title bar, a move strip, resize from all edges, square corners, an edge in the theme color, and a close button. | built, measured, checked by the owner on 8 December 2026 |
| 151-6d | A web fix found in 151-6. The "pop out all" window opens at the size of its tiles, not at 80% of the screen. | built, checked by the owner on 8 December 2026 |
| 151-6e | A web change found in 151-6. The camera settings show where the background blur runs. The stop preview button stays inside the voice & video dialog in a narrow window. | built, checked by the owner in the Windows app |
| 151-7 | The `native-windows` release job, `tools/windows-native-package.sh`, the `ci.yml` job, and `desktop-changed.sh`. The slice also removes the Electron Windows build from the release, which the plan had in 151-10. | built, package script measured in the virtual machine, the job ran on GitHub for v0.15.0 |
| 151-8 | Update core: the Ed25519 check, the sums parser, the archive name, the layout, cleanup, the signer check, and the key pin test. The Ed25519 tests use the RFC 8032 vectors and the release vector in `verify.test.ts`. | built, 125 tests pass in the virtual machine |
| 151-9 | Update user interface, hand-over, rollback, import of servers from Electron, and the write back of `skippedVersion` to the Electron config. | built, checked in the virtual machine with a fake release, the rehearsal is open |
| 151-10 | The parity review and three closed gaps: the start server, the return to the server screen, and fullscreen with Ctrl+Q and saved window placement. Also the README text, CHANGELOG, and open items. | built in code, measured in the virtual machine. The rehearsal release from a real tag is open. It is the last step before the first native release |
| 151-11 | Removal of the `win32` code in `desktop/`. The plan said to do it after one release cycle. The owner decided to do it right after v0.15.0. | built on 8 December 2026 |
| 151-12 | The title bar of the main window takes the colors of the chalk theme, and shows no icon and no title text. | built and measured in the virtual machine, Windows 10 and real hardware open |
| 151-13 | The shell part of an opt-in compact title bar. With the option on, the main window has no title bar. The shell stores the option, draws a top resize edge, and runs the minimize, maximize, and close requests of the page. | built and measured in the virtual machine, accepted by the owner on 9 December 2026 |
| 151-13b | The page part of the compact title bar. The chalk header moves the window and holds the three window buttons. The appearance settings get the check box. | built and measured in the virtual machine, accepted by the owner on 9 December 2026. The snap layout menu and the full-width layout check are open |
| 151-14 | The compact title bar is the default, and the check box turns it off. The page claims the frame only while the chalk header is on screen. | built and measured in the virtual machine on 9 December 2026, Windows 10 and real hardware open |
| 151-15 | The three window buttons of the compact title bar are 20 px wide, and the compact header has the normal header height. | built and measured in the virtual machine on 10 December 2026, Windows 10, real hardware, and the full-width layout open |

The owner approved this build order on 8 December 2026. The slice numbers do not change.

1. 151-3
2. 151-3b
3. 151-5
4. 151-4
5. 151-6
6. 151-7
7. 151-8
8. 151-9
9. 151-10
10. 151-4b, after the first release
11. 151-11
12. 151-12
13. 151-13 and 151-13b
14. 151-14
15. 151-15

The Electron app has no native sound-device signal either, because both apps use the `devicechange` event of Chromium.
Slice 151-4b therefore adds a new capability, and parity does not need it.

The first release that replaces Electron needs slices 151-3 to 151-9 done. They are done.
Slice 151-7 broke this order on purpose, and slice 151-9 closed the gap (see "Open: rehearsal").
The native app must update itself, and it must keep the tray, idle detection, notifications, badge, and call pop-out that the Electron app has.

Commit messages are `phase 151-<slice>: <summary>`. The owner commits.

## Result of 151-1

Status: built. One item of the manual checklist is open: a redirect away from the server.

The developer built and tested the code in a Windows 11 ARM64 virtual machine (version 26H2), on 8 December 2026.
The WebView2 runtime was 158.0.4370.33.

Measured:

- `dotnet build -warnaserror` gives 0 warnings.
- The test runner passes 30 of 30 tests. They port `RulesTests.swift`, `ServerProbeTests.swift`, and `ServerListTests.swift` from `ios/SharedTests/`. They add tests for the origin, the label, the JSON store, and bad list entries.
- The Debug build opened a local chalkd (`http://localhost`) and showed the sign-in page in WebView2.
- The Electron app keeps its data in `%APPDATA%\chalk-desktop`. The folder exists on the virtual machine, because the Electron build ran there.
- `desktop.json` in that folder exists only after the Electron app saves a server. The folder holds only Chromium profile folders, because that Electron run never saved a server. The import of slice 151-9 is therefore not checked against a real file.

Measured on 8 December 2026, in a Debug build against a local chalkd at `http://localhost`:

- Automated driving works with no code in the app. The app accepts the standard WebView2 variable `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`, and Playwright connects through `connectOverCDP`. The port listens on the loopback of the Windows machine only.
- A full signup ran in the app: password (client-side Argon2id), TOTP, the recovery screen, and the identity phrase. The chat UI then loaded. This covers sign-in with a password and TOTP for a new account. Sign-in of an existing account is open.
- WebView2 reports WebCrypto Ed25519, `setSinkId`, `getDisplayMedia`, and `navigator.setAppBadge` as present. The `Notification` permission is `"default"`.
- WebAuthn is present, but `isUserVerifyingPlatformAuthenticatorAvailable()` is false on the virtual machine. Windows Hello is possibly not configured there, so the passkey check must run on a machine with Windows Hello.
- The camera, microphone, and notification permissions are in the state `"prompt"`. Without a handler, WebView2 shows its own permission prompt. Slice 151-2 adds the handler that grants them for the server origin only.
- `enumerateDevices` before a permission grant returns one audio input, one video input, and one audio output, with empty ids and labels.

Publish size:

| Architecture | `chalk.exe` | Zip |
| --- | --- | --- |
| win-arm64 | 54.9 MB | 48.7 MB |
| win-x64 | 56.1 MB | 50.5 MB |

The Electron build for `win32-arm64` is 221.2 MB.

Checked by hand by the owner on 8 December 2026, in the Debug build on the Windows 11 ARM64 virtual machine:

- Screen share in a call works (item 4).
- A download lands in the Downloads folder.
- The camera of the Windows side looks good in a call (item 3).

Open, by hand with the owner:

1. Sign in to an existing account with a password and a TOTP code. Done. Automated probes signed in the existing Windows test account several times on 8 December 2026.
2. Deferred: register and use a passkey through Windows Hello. This checks the assumption that `nativeAppPresent` stays false. The owner skipped it on 8 December 2026. It is not a blocker for the phase. It can run later on real hardware.
3. Join a call with microphone and camera. Done. An automated probe checked audio and receive on 8 December 2026, and the owner checked the camera of the Windows side by hand. See "Result of 151-2".
4. Share the screen. Done.
5. Moved to slice 151-4b: select an output device in the call settings.
6. Done in slice 151-4b: `devicechange` fires on a hot-plug (three events for one driver install) and on a change of the Windows default device (two events). The `default` and `communications` entries show the name of the device that holds the role, with the prefix `Default - ` or `Communications - `. See "Result of 151-4b".
7. Done in slice 151-4b: the mic hot-plug checklist of [PHASE-122-MICSWAP.md](PHASE-122-MICSWAP.md) passed with a virtual device. The `AudioServiceSandbox` switch is not needed. See "Result of 151-4b".

If item 1 or item 3 fails in WebView2, the stop rule applies. The probe call did not fail.

### Build and test on Windows

Run these commands from the repo root on a Windows machine with the .NET 10 SDK. The test runner now has 52 tests:

```
dotnet build windows/chalk.Tests -warnaserror
dotnet run --no-build --project windows/chalk.Tests
dotnet run --no-build --project windows/chalk.Tests <filter>
dotnet run --project windows/chalk
```

The build of the test project also builds the app.
The second command runs all tests. The third command runs the tests whose name contains the filter text.
The fourth command starts the app. A Debug build accepts a local `http://localhost` server.

To publish, run one command for each architecture in the `windows/` folder:

```
dotnet publish chalk -c Release -r win-arm64 --self-contained -p:PublishSingleFile=true -o publish\win-arm64
dotnet publish chalk -c Release -r win-x64 --self-contained -p:PublishSingleFile=true -o publish\win-x64
```

The csproj does not set `SelfContained` or `PublishSingleFile` on purpose, and the command line passes them.
The csproj sets compression and native-library extraction for the single file.
The Release output then holds only `chalk.exe`, because the csproj drops the `.pdb` file and the XML documentation files of WebView2.
A Debug build reports `0.0.0-dev` unless you pass `-p:Version=<version>`.

The code is edited in this repo only.
The copy on the Windows machine is a scratch mirror.

## Result of 151-2

Status: built. The tests pass (52 of 52, 22 of them new), and an automated probe passed 14 of 14 checks.

What the slice added:

- `windows/chalk/Bridge/bridge.js` is an embedded resource. It does nothing unless it runs in the top frame of the server origin. It wraps `chrome.webview.postMessage` with request ids, and it defines `window.chalkDesktop` as a frozen object that the page cannot replace: `{shell: "chalk-windows/<version>", platform: "win32", handlers: {chalkShell}}`. The mark has the shape of the Mac mark, plus `handlers`, because WebView2 has no message handler that replies, as WebKit has.
- `ShellBridge.cs` builds the script. It writes the server origin and the mark into the script as JSON strings. It keeps only letters, digits, and dots of the version. It answers one request, `chalkShell` with `{op: "switchServer"}`. A source on another origin gets the error `refused`, and all other requests get `unknown request`.
- There is no `print` op. The Mac app replaces `window.print` only because WKWebView cannot print. WebView2 prints by itself.
- The shell gets messages of the top-level document only, and `bridge.js` runs in the top frame only. This keeps out the messages of a subframe.
- `LinkRule.cs` ports `LinkRule.swift`. A new window request from the page is loaded in the main window if it is on the server origin. An external link opens the default browser. A request for `about:blank` keeps the WebView2 default popup until slice 151-6 builds the child window.
- `PageRecovery.cs` ports `PageRecovery.swift` without the background part, because a desktop window has no background state. A render process failure reloads the page. The third failure within 60 s returns to the server screen. A browser process exit returns to it at once.
- `Permissions.cs` grants camera, microphone, notifications, and clipboard read, and only to the server origin. WebView2 shows its own picker for screen share, so that kind needs no entry.
- `ServerProbe.PageProblem` ports `ServerProbe.pageProblem`. WebView2 reports a 4xx or 5xx page as a failed navigation, so the check runs before the first-load rule of slice 151-1.
- `WindowMemory.cs` saves the bounds and the maximized state under the settings key `window`, and the zoom factor under `zoom`. A restore needs at least 120 pixels by 60 pixels of the window on a working area of a screen. The window grows to the minimum size first. A zoom factor from 0.25 to 5 is accepted.
- Downloads need no code. The WebView2 default saves a file in the Downloads folder under a free name.
- `web/src/ios-shell.ts` returns `chalkDesktop.handlers.chalkShell` for a mark that starts with `chalk-windows/`, so the page shows the switch-server item. `nativeAppPresent` stays false, because WebView2 is Chromium and the passkey notes are for WebKit.

Measured on 8 December 2026, by an automated probe over the Chrome DevTools Protocol against the Debug build and a local chalkd. 14 of 14 checks passed:

- The mark is shell `chalk-windows/0.0.0dev`, platform `win32`. It is frozen and the page cannot replace it. `chalkShell` is present, and an unknown op gets `unknown request`.
- `getUserMedia` with audio and video resolves with no prompt. The test machine gives a virtual microphone and camera.
- After the grant, `enumerateDevices` lists these entries for the microphones: `Default - Microphone ...` (id `default`), `Communications - Microphone ...` (id `communications`), and the physical microphone. It lists the camera. It lists the same three kinds of entry for the speakers. This answers the question of slice 151-1 about what the `default` and `communications` entries show. Slice 151-4b uses the answer.
- Geolocation is denied with error code 1. `Notification.requestPermission()` returns `"granted"`.
- `window.open` of `chrome://settings` and of a `file:` URL opens no window. `window.open` of `about:blank` opens a child window.
- The user menu of the page shows the switch-server item (`status-user-menu-switch-server`). Selecting it closes the page window and shows the server screen with the saved server.
- After a renderer crash (`Page.crash`), the app reloads the page. A marker that the probe set before the crash is gone, and the user is still signed in.
- The window placement is in `settings.json` after the page window closes.

A second probe drove a call on 8 December 2026, in the Debug build on the Windows 11 ARM64 machine, against a local chalkd. 11 of 11 checks passed:

- The probe drove the Windows app over the Chrome DevTools Protocol. A second account ran in headless Chromium on the Linux machine, with a fake camera and microphone.
- The browser account added the Windows account as a friend from the server directory. The Windows app accepted the request in the pending tab.
- The browser account opened the direct message and pressed the call button. The Windows app showed the incoming call card, and the probe pressed accept.
- One peer connection on the Windows side reached the state `connected`. The media went through the TURN server, over TCP on port 3478, which an SSH forward carried into the virtual machine.
- Both sides join a call muted, and the probe unmuted both. The Windows app then received about 6300 bytes per second of audio and sent about 6000 bytes per second. The browser received about 6000 bytes per second. The microphone of the Windows side is the audio input of the virtual machine from Parallels.
- The browser turned its camera on. The Windows app decoded 116 video frames in 6 s and showed the video in the call view.
- The Windows app left the call with the leave button, and all its peer connections closed.

The probe is local scratch and is not in the repo.

Checked by hand by the owner on 8 December 2026, in the Debug build on the Windows 11 ARM64 virtual machine:

- The camera of the Windows side looks good in a call. The probe had checked only receive.
- Screen share in a call works.
- An external link opens in the default browser.
- The zoom keys work.
- A download lands in the Downloads folder.

Moved to slice 151-4b, because they concern sound devices:

- The choice of an output device in a call.
- `devicechange` on a hot-plug and on a change of the Windows default device. Done in slice 151-4b.
- The mic hot-plug checklist of phase 122. Done in slice 151-4b.

Deferred: the passkey through Windows Hello. The owner skipped it on 8 December 2026. It is not a blocker for the phase. It can run later on real hardware.

Open, because the first probe did not check them:

- A redirect away from the server.

## Result of 151-3

Status: built. The tests pass (58 of 58). The owner checked all but one item by hand on 8 December 2026. A probe closed the last item on the same day.

What the slice added:

- `TrayRules.cs` holds the close rule. A close hides the window only if the user closed it, the app is not quitting, and the setting `closeToTray` is on. Windows shutdown, Task Manager end task, and application exit close the window. A missing setting or a value that is not a boolean counts as on, the default of the Electron app.
- `Tray.cs` shows the tray icon with the menu of `desktop/src/tray.ts`: **Open chalk**, **Switch server…**, and **Quit chalk**. A left click shows the window. The icon is the embedded `chalk.ico` at the small icon size, because a scaled `ExtractAssociatedIcon` is blurry. The update entries come in slice 151-9.
- `ShellContext.cs` hides a window on close as `TrayRules` says, and it ignores the closes that `Render` makes. It restores a minimized window with `ShowWindow` and `SW_RESTORE`, so that a maximized window stays maximized, and then it calls `SetForegroundWindow`. `ExitThreadCore` removes the tray icon, because the icon otherwise stays in the notification area until the mouse passes over it. The app now exits on **Quit chalk**, or on a close when the setting is off.
- `ServerForm.cs` has a check box with the label of the Electron picker page: "keep chalk running in the tray when the window is closed". `AppModel.CloseToTray` stores it in the settings.
- `SingleInstance.cs` allows one app for each user session. It uses a mutex in the `Local\` namespace. A second start connects to a named pipe and writes one byte. The pipe name includes the session id, because pipe names are machine-wide. Both sides use `PipeOptions.CurrentUserOnly`, so the client refuses a pipe that another user created. Before it writes, the second process calls `AllowSetForegroundWindow` with the process id of the pipe server, so that the running app can take the foreground. The running app shows the window only after it reads the byte.
- `bridge.js` has a `keydown` listener for Ctrl+Shift+S. It runs in the capture phase at document creation, before the page scripts. It accepts only trusted events. It tests `e.code` for `KeyS`, the physical key, so the layout does not matter. It stops the event and sends the `switchServer` request. The Mac app has the same shortcut (Cmd+Shift+S).

Rejected: `Form.ProcessCmdKey` for the shortcut. The WinForms WebView2 control does not pass Ctrl+Shift+S to it, and `ProcessCmdKey` never ran in the measurement.

Measured on 8 December 2026, in the Debug build on the Windows 11 ARM64 virtual machine:

- A step script in the desktop session posted `WM_SYSCOMMAND` with `SC_CLOSE`, which the close button sends. The window hid and the process kept running.
- A second start of `chalk.exe` left one process and showed the window again in the foreground.
- A `WM_CLOSE` from another process (`Process.CloseMainWindow`) arrives as `TaskManagerClosing`, and the app quits, as the End task command of Task Manager needs.
- Ctrl+Shift+S, sent through the DevTools protocol, closed the page window and showed the server screen. `SendKeys` does not work as a test for it, because it sends no scan code and the page sees an empty `e.code`.

Checked by hand with the owner on 8 December 2026:

- Done: the tray menu (**Open chalk**, **Switch server…**, **Quit chalk**) and a left click bring the window back.
- Done: with the check box off, a close of the window quits the app. The check box was the WinForms one at that time.
- Done: Ctrl+Shift+S on the real keyboard shows the server screen.

Closed on 8 December 2026, with no code change: a second start from the Start menu while another app has the foreground.
A script in the desktop session put Notepad in the foreground. It then pressed the real keys Win, "chalk", and Enter with `SendInput`, which starts chalk from the Start menu search.

- Case 1: the chalk window was open behind Notepad. Afterwards the foreground window was chalk. One chalk process ran, and it was the same process.
- Case 2: the window was hidden to the tray first, with the close button (`WM_SYSCOMMAND` with `SC_CLOSE`). Afterwards the window was visible and in the foreground. One chalk process ran, with the same process id.

The behavior is intended, and the owner confirmed it: a second start never opens a second app. It shows the window of the running app.

Note for tests: a bare `WM_CLOSE` from another process reads as `CloseReason.TaskManagerClosing` in WinForms, and the app quits by design. `TrayRules.OnClose` hides the window only for `UserClosing`. A test must send `SC_CLOSE` to imitate the close button.

## Result of 151-3b

Status: built. The tests pass (62 of 62). The owner checked the screen on 8 December 2026 and accepted it ("looks good").

The owner asked for this slice on 8 December 2026. The WinForms server screen did not look like chalk, and the connect button and the label of the check box were cut off.

What the slice added:

- `ServerScreen/index.html`, `server.css`, and `server.js` are the server screen as a page. They are embedded resources. The colors are the palette of the Mac server screen. The font is Cascadia Mono, because the Hack web font of the chalk page is not available offline.
- `ServerScreenBridge.cs` serves the three files from the origin `https://shell.chalk.invalid`. The top-level domain `.invalid` never resolves (RFC 2606), so the page cannot come from the network. It sets a `Content-Security-Policy` header that lets the page load only its own script and style. It parses the messages of the page (`ready`, `connect`, `open`, `forget`, and `closeToTray`) and refuses a message from another source. It writes the state that the shell pushes to the page.
- `ServerForm.cs` hosts the page in WebView2 in the shared environment. The page has no context menu, no accelerator keys, no zoom, and no status bar. DevTools stay on in a Debug build only. The page can go only to the shell origin, and new windows are refused. The shell opens only a server of the saved list.

Rejected:

- Restyle the WinForms controls. WinForms cannot draw the fonts, the rounded fields, and the focus rings of chalk.
- The gray design of the Electron picker. It is not the chalk look.

Measured on 8 December 2026, in the Debug build on the Windows 11 ARM64 virtual machine. An automated probe over the DevTools protocol checked 10 things:

- The page loads from the shell origin.
- The list shows the saved server.
- The prompt says "add a server".
- Connect is off while the field is empty.
- The tray check box shows the setting.
- The version line shows "chalk for Windows" and the version.
- The page gets no `chalkDesktop` mark.
- A bad address shows the error message in the page.
- Opening the saved server shows the chat page again.

Checked by hand on 8 December 2026: the owner looked at the new server screen and accepted it.

## Result of 151-6

Status: built. Measured on 8 December 2026 in the Debug build on the Windows 11 ARM64 virtual machine.
The tools were a DevTools probe and checks by hand with the owner.

Before this slice, `window.open("")` opened the own popup of WebView2.
The popup looked like an Edge window: a globe icon, a light title bar, and an `about:blank` address bar.
The opener could already write into it.

WebView2 (Chromium 158) also has `documentPictureInPicture`.
`requestWindow` opened the same plain popup with an address bar.
It was not a floating window, and it ignored the size that the page asked for (433 by 440 instead of 320 by 240).
The page then believed that its window floats when it does not.
The Electron app switched the API off for another reason: it froze (phase 104-6).
The Windows app now switches it off too, with the browser switch in `BrowserArguments.cs`.
The page then takes its plain-window path (`openPlain` in `web/src/voice/pip.ts`).
The comment in `MicSettings` that the desktop app has Document PiP off now holds for Windows too.

What the slice added:

- `ChildForm.cs` is the child window. It has the chalk icon, a dark title bar, and no address bar. It has no bridge script, and it denies all permissions. An in-app link loads in the main window, an external link opens the browser, and other targets are blocked. The page closes it with `window.close`.
- `ChildWindowRules` reads the features string of `window.open`. The size is in CSS pixels, clamped to 100 through 8192 like `parseWindowFeatures` in `desktop/src/links.ts`. The default is 520 by 680, like `childWindowOptions` of Electron. The position is used only if it is on the working area of a screen. Otherwise the window is centered.
- `MainForm.cs` takes a deferral in `NewWindowRequested`, creates the `ChildForm` in the shared environment, and sets `args.NewWindow` before it completes the deferral. If the start fails, the child closes.
- The children close with the main window (quit, server switch). A hide to the tray keeps them, like Electron.

Measured after the slice: `window.open("", name, "popup=yes,width=400,height=300,left=..,top=..")` opens a chalk window with an inner size of exactly 400 by 300.
The opener writes into it.
`window.open` with the same name returns the same window.
`close()` closes it, and the opener sees `pagehide`.

Checked by hand with the owner:

- The pop-out of the camera tile works.
- Screen share works, including the picker. The picker offers system audio.
- The pop-out of a screen share closes on its own when the share stops.
- A hide to the tray leaves the pop-outs open, and Quit closes all windows.

## Result of 151-6b

Status: built. On 8 December 2026 the owner saw that the pop-out stays smooth with the main window in the tray.

The owner saw the popped-out video stutter with the main window in the tray.
The camera graph (`web/src/voice/camera-chain.ts`) draws each frame to a canvas from `window.setInterval`.
A hidden page throttles its timers to about once per second.
With the main window hidden, the pump fell from 30.4 to about 1.0 ticks/s, and the popped-out video to 0.9 fps.
Shown again, the video ran at 30 fps.
The user was alone in the room, so there was no peer connection.

The old comment in `camera-chain.ts` said that a page with a live `getUserMedia` stream and an `RTCPeerConnection` is exempt from this throttling.
That holds only for the intensive throttling of Chrome, which starts after about five minutes hidden.
It does not hold for the basic throttling of once per second.
Chrome lifts the basic throttling for a page that plays audible sound.

The canvas track is also the track that the call publishes.
A peer possibly got about 1 fps too while the page was hidden.

What the slice added:

- `web/src/voice/ticker.ts`: `startTicker` runs the clock in a dedicated worker, whose timers a hidden page does not throttle. It falls back to `window.setInterval` if there is no worker URL (tests), if `new Worker` throws, or if the worker reports an error.
- `web/src/voice/tick-worker.ts` is the worker. It posts a message for each tick.
- `web/build.mjs` builds the worker to `dist/tick-<hash>.js` and compiles the URL into the bundle as `__TICK_WORKER_URL__`, as it does for `__MEDIAPIPE_BASE__`. The CSP has `worker-src 'self'`, so the worker must be a same-origin file. The name has a hash of the bytes, because `spa.go` serves the files of `dist` as immutable.
- `camera-chain.ts` runs the pump on `startTicker`.
- `mic-chain.ts` runs the 50 Hz mic gate on `startTicker` too. In a hidden page with no audible sound, the voice detection gate could open up to about one second late on a window timer.
  The gate was not measured separately. The worker clock is the same one that the camera measurement proved.

Measured after the fix, with the main window hidden: the pump ran at 30.4 ticks/s and the pop-out at 29.6 fps.

Open: the frame rate that a peer receives while the page is hidden. Measure it with a second account in the call.

## Result of 151-6c

Status: built. The owner checked the frame by hand and said "much better". The checks ran in the Debug build, in the Windows 11 ARM64 virtual machine.

The owner asked for a call pop-out with a minimal frame: no title bar, a rectangle, and thin sides and bottom.

What the slice added:

- The pop-out has no title bar and keeps the native sizing frame (`FormBorderStyle.Sizable`). `WM_NCCALCSIZE` lets the default compute the client area, and then it puts the top edge back. Only the caption and the top border go away. The left, right, and bottom edges keep the resize zone of Windows, outside the visible edge. A maximized window keeps a top inset equal to the side inset, so the top does not go off the screen.
- `WM_NCHITTEST` lets the default answer first. Only where it answers `HTCLIENT` does `FrameRules.Hit` apply. The top 4 px (scaled by DPI) resize, and the top corners within 14 px give the corner grips. The rest of the 12 px strip moves the window (`HTCAPTION`). All other points are the page.
- DWM sets dark mode, square corners (`DWMWA_WINDOW_CORNER_PREFERENCE` with `DWMWCP_DONOTROUND`), and a 1 px edge in the theme color (`DWMWA_BORDER_COLOR`). `SetWindowPos` with `SWP_FRAMECHANGED` applies the new frame. Then the code resizes the window, so the client area is the asked content size plus the strip.
- The close button is a label over the top-right corner of the page. It shows while the cursor is in the top-right 72 px zone. A timer of 100 ms reads the cursor position, because the WebView2 control takes the mouse messages over the page. The button turns red on hover, and a click closes the window.
- `FrameColors` holds the edge (`--chalk-border`), the button (`--chalk-bg-elev`), and the text (`--chalk-fg`). `FrameColors.Script` runs in the main page. It resolves each variable through the computed color of a hidden probe span, so every theme gives `rgb(r, g, b)`. `Parse` accepts only an array of three opaque `rgb` or `rgba` colors. Anything else gives the default, the green palette of the Mac app and the server screen.
- `MainForm.PaintChild` runs the script when a pop-out opens and each time a pop-out activates. A theme change shows at the next click into the pop-out.

Rejected:

- `FormBorderStyle.None` with a drawn border of 4 px. The owner found that the window could not be resized. Windows sizes a window from `HTLEFT` and the like only if it has a sizing frame (`WS_THICKFRAME`). Moving worked.
- The default frame of Windows 11. It rounds the corners, and the owner asked for a rectangle.

Measured on 8 December 2026:

- The inner size is 480 by 360, as the page asked.
- Screenshots show the square corners, the 1 px edge, and the top strip.
- With the cyberpunk theme, the edge and the strip take its purple (`#4a2a8a`).

Checked by hand on 8 December 2026: move, resize from all edges, and the close corner.

## Result of 151-6d

Status: built. The owner checked it in the Windows app with a camera tile and a screen share tile, and it works.

The owner sent a screenshot of the board ("pop out all", phase 120-1) with two tiles. The grid filled about half of the height, and the rest was black above and below.

Cause: `boardWindowSize` in `web/src/voice/board.ts` opened the window at 80% of the screen, capped at 1280 by 800, for any number of tiles.

What the slice changed:

- `boardWindowSize` takes the tile count `n`, which defaults to 1. `openBoard` passes `tiles.length`.
- The old box is the upper bound.
- The grid is the one of `boardLayout`: `ceil(sqrt(n))` columns, a gap of 8 px, a name strip of 22 px, and 16:9 pictures.
- The window gets the full width and the height of the grid.
- If the grid is taller than the cap, the height stays at the cap and the width shrinks to fit the grid.

Tested sizes: one tile on 1920 by 1080 gives 1280 by 749. Two tiles give 1280 by 391. Four tiles give 1280 by 774. Sixteen tiles give 1236 by 800. One tile on 1000 by 700 gives 800 by 479.

The board sets the window size only when it opens. Tiles that join or leave later keep the window size. The user can resize the window.

## Result of 151-6e

Status: built. The tests pass: tsc, 2235 of 2235 web tests, and the build. The owner checked it in the Windows app.

The owner asked if Windows has a native background blur. Chrome has the `backgroundBlur` constraint. On Windows it maps to Windows Studio Effects, on hardware that has a neural processing unit (NPU). chalk already prefers it (phase 52) and falls back to its own MediaPipe WASM blur. The camera settings did not say which one ran.

What the slice changed:

- `blurSourceLabel(plan, windows)` in `web/src/voice/camera-effects.ts` returns the line under the preview. The plan "native" names Windows Studio Effects on Windows and "your system's camera effects" elsewhere. The plan "processor" says that chalk does the blur on this computer, because the camera has no blur of its own. The plan "off" gives no line.
- `onWindows()` is true in the Windows app (`chalkDesktop.platform` is "win32") or when the user agent names Windows.
- `onBlurPlan(plan)` is a new optional callback of `VoiceCallCallbacks`. The call sends the plan after `applyBlurTo` if the camera chain is still the same one. It sends "off" when blur gives up, when the call parks, and when the call ends.
- The session snapshot has `blurPlan`, "off" by default.
- `CameraPreview` in `web/src/components/MicSettings.tsx` tracks the plan of its own preview chain. While a stream shows, it renders the label (test id `camera-blur-source`). It uses the plan of the call if the preview shows the picture of the call, and its own plan if not.

The preview resets its plan to "off" when blur gives up and at cleanup, so the label never names a blur that does not run.

Second fix: the stop preview button ran out of the voice & video dialog in a narrow window. The rule `.chalk-profile-camera-preview` in `web/src/theme.css` now has `flex-direction: column` and `min-width: 0`.

One new test in `web/src/voice/camera-effects.test.ts` covers the three plans on and off Windows.

## Result of 151-5

Status: built. The 72 C# tests pass. The checks ran on 8 December 2026 in the Debug build, in the virtual machine.

What the slice added:

- `Toasts.cs` builds the toast XML and the toast tag, and it shows and closes toasts. The text goes in through `XElement`, so it is escaped. The toast is always silent, because the page plays its own sound. The page tag becomes the toast tag, so a new notification with the same tag replaces the old one. A tag longer than 64 characters becomes the first 64 hex characters of its SHA-256.
- `AppIdentity.cs` sets the app user model ID and creates the Start menu shortcut if it is missing. Release uses `org.chalk.desktop` and `chalk.lnk`, the values of the Electron app, so an existing Electron shortcut already serves. Debug uses `org.chalk.desktop.dev` and `chalk dev.lnk`. The code never retargets a shortcut. Slice 151-9 does that on update.
- `Badge.cs` draws the red badge and sets it as the overlay icon of the taskbar button. The tray tooltip shows the count too.
- `bridge.js` defines `navigator.setAppBadge` and `navigator.clearAppBadge`, with the rules of the Mac shim. The chat page has no branch for native shells.
- `MainForm` hides the WebView2 control when the window is in the tray or minimized, so the page sees `visibilityState` "hidden".

Design differences to the plan:

- The plan said "toasts through the `Notification` shim". The build uses the `NotificationReceived` event of WebView2. No script shim for notifications exists. Only the badge has a shim.
- The plan named a `chalkNotify` handler and the pushes `__chalkNotifyClick` and `__chalkNotifyPermission`. The Windows app has none of them. The design section now matches the build.

Found and fixed:

- `ToastNotifier.Setting` throws for an unpackaged app, and this made every toast fail. The code does not read it now. Windows applies the setting of the user.
- The hidden page reported "visible" and focus true, so chalk sent no banner. Fix: the control hides before the form hides. Measured after the fix: "visible" when shown, "hidden" in the tray and when minimized, and "visible" after a restore.

Checked by an automated probe:

- A page notification shows as a Windows toast with the title "chalk dev", the chalk icon, and escaped text.
- The page gets its `show` event.
- `navigator.setAppBadge` is the shell shim, and it resolves.
- `setAppBadge(3)` shows a red 3 on the taskbar button.
- The app created `chalk dev.lnk` in the Start menu programs folder at the first start.

Checked by hand: the owner sent a direct message from another account while chalk was in the tray. A toast showed, and a click on it opened the chalk window in the right chat.

Note for testers: a parked page (Parking Lot) sends no banners by design (phase 53). It plays only the sound.

Still open:

- After the window comes back from the tray or from minimized, typing must go into the page without a click. The automated test cannot activate the window.
- A toast click after the app quit is not handled, because the app has no COM activator. The Electron app has the same limit.

## Result of 151-4

Status: built. The checks ran in the Windows 11 ARM64 virtual machine.

What the slice added:

- `SystemIdle.cs` has `IdleRules`, which holds the idle rule and makes no Windows calls, and `SystemIdle`, which reads the signals. `IdleTests.cs` tests the rule.
- `SystemIdle` owns a hidden top-level window. It is not message-only, because a message-only window gets no broadcasts. The window receives the session events and the power setting events.
- The 15 s timer, a lock or unlock, a monitor state change, a user presence change, and a resume each raise `Changed`. The shell then pushes the state to the page window.
- The page gets the push only if the top document is on the server origin.
- A user presence change only pushes. It does not count as locked, because the page applies its own idle threshold to `idleMs`.
- `bridge.js` defines `chalkDesktop.idle` with `get` and `subscribe`, the contract of `web/src/presence/desktop-idle.ts`.

Checked with a DevTools probe:

- `chalkDesktop` had the keys `shell`, `platform`, `idle`, and `handlers`, and `idle` was frozen.
- `get()` answered.
- A push came every 15 s, and `idleMs` rose between pushes. After the unsubscribe, the pushes stopped.
- After Win+L, a push with `locked` true came at once, outside the 15 s rhythm. It came from the session event.
- During the password entry the pushes stayed locked.
- After the unlock, a push with `locked` false came at once.

Not measured in the virtual machine, and open for real hardware:

- A monitor that goes off.
- A change of user presence.
- A resume from standby.

### Open: standby with chalk open

Users reported early that the Electron Windows app prevented standby.
The Electron code in `desktop/` has no `powerSaveBlocker`.
This is not part of slice 151-4.

`powercfg /requests` in the virtual machine showed no request from chalk.
It showed none with the app idle, and none with a live mic stream and a playing `AudioContext`.
The only entry was Parallels Tools (DISPLAY).
The virtual audio driver possibly files no request, so this proves nothing for real hardware.

The likely cause is `web/src/notify/player.ts`.
It keeps one `AudioContext` running from the first user gesture for the whole session.
On real hardware, Windows lists a running output stream as "An audio stream is currently in use" under SYSTEM, and this blocks sleep.
This is page code, so it affects the native app and the Electron app in the same way.

Next step: run `powercfg /requests` on real hardware with chalk open after one notification sound.
If the entry shows, the fix is in the page: suspend the context after a sound, and resume it before the next one.

## Result of 151-4b

Status: built. The C# runner passes 138 of 138 tests, and 8 of them are new (`windows/chalk.Tests/AudioTests.cs`).
The measurements ran on 8 December 2026 in the running app (Debug build, over CDP) in the Windows 11 ARM64 virtual machine.
Two checks are open for real hardware: a USB headset that is plugged in and unplugged, and Bluetooth.

What the slice added in the shell:

- `SystemAudio.cs` has three parts. `AudioState` holds the names of the default devices, for capture and render, each for the default and the communications role. `AudioRules` is pure logic. `SystemAudio` is the COM interop for `IMMDeviceEnumerator`, `IMMDevice`, `IPropertyStore`, and `IMMNotificationClient`, written by hand. No package was added.
- `AudioRules.Counts` decides which events reach the page:
  - An added, removed, or changed-state device always counts.
  - A change of the default counts only for the roles console and communications. A change of the multimedia role does not count.
  - A change of a property counts only for `PKEY_Device_FriendlyName`.
- One change of the default raises up to three callbacks. The callbacks only post to the UI thread. A timer of 300 ms (`AudioRules.SettleMs`) waits after the last event, and then `Changed` fires once.
- `Read` gets the friendly names of the four defaults. If there is no enumerator, the state is empty and no event fires.
- `ShellBridge.cs` has the handler `chalkAudio`. The request `{op: "get"}` gets the reply `{capture: {default, communications}, render: {...}}`. The push is the message `{audio: ...}` with no id.
- `MainForm.cs` has `PushAudio`. `PushIdle` and `PushAudio` share `PushToServerPage`, which pushes only to a top document on the server origin.
- `ShellContext.cs` creates `SystemAudio` in the constructor, because it needs the UI synchronization context. It sends each `Changed` to `PushAudio`, and it disposes the object at exit.
- `bridge.js` defines `chalkDesktop.audio` with `get` and `subscribe`. The push for idle and the push for audio share one `fanOut` helper.

What the slice added in the web client:

- `web/src/voice/desktop-audio.ts` checks the bridge by its shape, as `presence/desktop-idle.ts` does. `toAudioState` turns any value into a state or `null`. `followedRole` says that `""` and the `default` entry of Chromium follow the default role, `communications` follows the communications role, and any other id follows none. `micRoleMoved` compares two states for the role that the saved mic follows. `roleMarks` and `markedLabel` add `(windows default, communications)` to a picker row. `windowsDefaultHint` gives the line `windows default: <name>`. `watchDesktopAudio` subscribes first and then gets the opening state, so that a push that comes before the reply wins.
- `micSwapNeeded` in `web/src/voice/device-resolve.ts` is the decision of the device watch. It takes the moved role as a fourth input.
- `startDeviceWatch` in `web/src/voice/call.ts` also subscribes to the shell. A push uses the same 800 ms settle timer as `devicechange`. A push that names another device for the followed capture role sets a flag, and `deviceChangeTick` takes the flag and captures the mic again. The sentence "on macOS the OS default moving is invisible to us" in the comment stays true for macOS and for browsers.
- `useMediaDevices` in `web/src/voice/device-prefs.ts` also refreshes on a push. The new hook `useDesktopAudio` gives the state to the pickers.
- `MicSettings.tsx`: the mic and output pickers mark the rows of the two Windows roles. A line under the select names the Windows default (test id `<testId>-windows-default`).

Rejected: the Windows name inside the closed select. The owner chose the line under the select, because the long name was cut off in the closed select.

How the measurements ran:

- A second microphone and a second speaker came from VB-Audio VB-CABLE (Driver Pack 46, signed). The driver was installed on the virtual machine only, for this test. It is not a dependency of chalk.
- The Windows default moved with the undocumented interface `IPolicyConfig` (`SetDefaultEndpoint` and `SetEndpointVisibility`). The Sound control panel uses the same calls.

Measured:

- `chalkDesktop.audio.get` answers the four names. They equal the labels of the physical devices of Chromium exactly.
- A plain capture and an exact `default` capture both report `getSettings().deviceId` as `default` and the label `Default - <name>`. An exact `communications` capture reports `communications`. A saved `default` therefore acts like `""`, and it does not swap at every `devicechange`.
- The driver install gave one coalesced push and three `devicechange` events of the browser.
- A move of the Windows default gave a push about 300 ms after the change. Chromium also fires `devicechange` twice on a change of the default. The trigger therefore existed before the slice, and the decision was missing. In a call with the system default mic, the page now captures the mic again on the new default. This happens about 850 ms after the push, because of the 800 ms settle time. Before the slice, nothing happened while the old mic stayed present.
- The pickers update live while the settings dialog is open.

Phase 122 hot-plug on the Windows app:

- Disabling the in-use default mic endpoint during a call made Windows fall back to the other mic. A push came, and the page captured the mic again onto it.
- Enabling the endpoint again made Windows restore it as the default, and the page followed.
- There was no restart and no refused capture. The problem of phase 122 does not occur in WebView2, so the switch `AudioServiceSandbox` (122-2) is not needed in the Windows app. The result is also in [PHASE-122-MICSWAP.md](PHASE-122-MICSWAP.md).
- To disable the endpoint, use the Sound control panel. Disabling the PnP node of the endpoint with `pnputil` changes nothing in Core Audio: no callback and no `devicechange`.

Still open, on real hardware: a USB headset that is plugged in and unplugged, and Bluetooth.

## Result of 151-11

Status: built on 8 December 2026. The type check of `desktop/` passes, 65 of 65 tests pass, and the build passes.

The plan said to remove the `win32` code of `desktop/` after one release cycle.
The owner decided to do it right after v0.15.0.
The option of an emergency Electron build for Windows without a revert is gone with it.

Removed:

- `desktop/src/main.ts`: `setAppUserModelId` for `win32`.
- `desktop/src/selfupdate/apply.ts`: `retargetShortcuts`, `APP_USER_MODEL_ID`, and the Windows paragraph of the header. The header describes Linux and macOS.
- `desktop/src/selfupdate/verify.ts`: `win32` leaves the type `Platform`, and `expectedArchive` returns `null` for it.
- `desktop/src/selfupdate/updater.ts`: `windowsTar`, and `win32` in the guard of `prepareUpdate`. `exeName` returns `chalk` on every platform and keeps its parameter as `_platform`.
- `desktop/src/screenshare.ts`: the `loopback` system audio branch of Windows.
- `desktop/src/tray.ts`: the 16 px case for Windows.
- `desktop/package.mjs`: `win32metadata`.
- Tests: `verify.test.ts` expects `null` for `win32`, and `updater.test.ts` has no `win32` guard.
- Comments that named Windows: in `updater.ts` (`hoistSingleDir`), `idle.ts`, `window.ts`, and `tray.ts`.

Kept on purpose:

- `desktop/icons/gen.mjs` and `desktop/icons/icon.ico`. The file `windows/chalk/chalk.ico` is a byte-for-byte copy of `icon.ico`, and `gen.mjs` is the only tool that renders it.
- `desktop/src/selfupdate/key-windows.test.ts`. It pins the release key of the native app against `key.ts`.
- The line for a Windows zip in the sums fixture of `verify.test.ts`. The real `SHA256SUMS.desktop` lists the native Windows zips, and the Linux updater must skip them.

Effect for users: none on Linux.
Electron copies that are already installed on Windows keep their own code, and they still update into the native app.

## Result of 151-12

Status: built and measured in the Windows 11 ARM64 virtual machine. The test runner passes 142 of 142 tests.

The title bar of the main window takes the colors of the active chalk theme.
It shows no icon and no title text.
The change has no code in `web/`.

Design:

- `windows/chalk/Bridge/bridge.js` reads `--chalk-bg`, `--chalk-fg`, and `--chalk-border` through a hidden probe span.
- The script sends the three colors as the request `{op: "theme", colors: [caption, text, border]}`. It sends only when the colors change.
- The script sends at the load event and after each change of `data-theme` on the root element. The observer starts at the load event, because the root element does not exist at document creation. An observer that started at document creation never fired.
- `ShellBridge` accepts three opaque `rgb` or `rgba` strings and replies true. Other input gets the error "bad colors". A request from another origin gets "refused".
- `TitleBar.Apply` sets four DWM attributes: 20 (dark mode, from the relative luminance of the caption), 35 (caption color), 36 (text color), and 34 (border color). Windows 10 knows only attribute 20 and ignores the colors.
- `TitleBar.HideCaption` calls `SetWindowThemeAttribute` with `WTNCA_NODRAWCAPTION` and `WTNCA_NODRAWICON`. The bar then draws no icon and no title. The taskbar and Alt+Tab keep both, and the taskbar icon stays.
- `MainForm` keeps the colors and applies them when the handle is created. The colors are the green theme until the page sends others, so the bar is never white at the start.
- `MainForm.ApplyTheme` also paints all open child windows at once. Before, a pop-out took a theme change at its next activation. The repaint on activation stays.

Decisions from the owner:

1. A tinted native title bar. The alternative was a frameless title bar that the page draws. The owner rejected it. It needs these parts: new resize edges, the snap layout on the maximize button, maximize on double-click, keyboard access, and code in `web/`.
2. The icon and the text "chalk" are removed from the bar, because they repeat the logo row of the page below the bar.
3. A lower bar than the native height. The idea was a strip that the shell draws, with its own minimize, maximize, and close buttons, as the child window of 151-6c does. The owner declined it. The native height stays.

Measured in the virtual machine:

- The bar has the right colors for the green, tokyo-night, light, and catppuccin-latte themes.
- The bar follows a change of `data-theme`.
- A light caption gives dark caption buttons.
- The bar shows no icon and no title. The taskbar icon stays.

Tests: `ThemeColorsAreAccepted`, `BadThemeColorsGetAnError`, `ThemeFromAnotherOriginIsRefused`, and `DarkFollowsTheCaption`. The last test checks `--chalk-bg` of each theme against its color scheme.

Open:

- A check on Windows 10. The API documentation says that Windows 10 does not know the attributes 34, 35, and 36, but it knows the attribute 20 (dark mode). The result on Windows 10 is unknown until the check runs.
- A check on a real-hardware Windows 11 machine.

## Result of 151-13

Status: built and measured in the Windows 11 ARM64 virtual machine, and accepted by the owner on 9 December 2026.
The test runner passes 153 of 153 tests, with 11 new tests in `CompactFrameTests.cs`.
The web client has 5 new tests in `web/src/desktop-frame.test.ts`.
Slice 151-13 is the shell. Slice 151-13b is the page.

The Windows app has an option, "compact title bar", in the appearance settings.
The option is off by default in 151-13. Slice 151-14 made it on by default (see "Result of 151-14").
If the option is on, the main window has no title bar.
The window buttons move into the chalk header, and the header moves the window.

Design of the shell (151-13):

- `windows/chalk/WindowFrame.cs` holds the rules without window code: `WindowRequest`, `FrameRequest`, `FrameState`, and `FrameOption`.
- `FrameOption.Frameless` is true only if the option is on, the page layout can show the bar, and the window is not fullscreen.
- `AppModel.CompactTitleBar` keeps the option in the settings store under the key `compactTitleBar`. A missing value or a value that is not a boolean counts as off in 151-13. In 151-14 it counts as on.
- `chalkShell` has three new ops. The op `frame` takes `{compact, active}` and stores the option. The op `frameGet` returns `{compact, maximized, fullscreen}`. The op `window` takes `{action}` with "minimize", "maximize", or "close". The errors are "bad frame" and "bad window action".
- `MainForm` sets `IsNonClientRegionSupportEnabled`, so an area with the CSS `app-region: drag` gets the behavior of a title bar.
- `MainForm.WndProc` answers `WM_NCCALCSIZE` and `WM_NCHITTEST` in a frameless window, as `ChildForm` does. The top resize edge comes from `FrameRules.Hit`.
- A normal frameless window keeps a top edge of 4 px at 96 DPI in the caption color. The edge is the grip for the resize. A maximized window has no edge.
- `MainForm.ApplyFrame` runs when the option changes, when the page layout changes, when the window state changes, and after fullscreen. It pushes the new state to the page.
- A close request calls `Form.Close`, so the close-to-tray rule applies.
- `bridge.js` gives the page `chalkDesktop.frame` with `get`, `set`, `window`, and `subscribe`.

Design of the page (151-13b):

- `web/src/desktop-frame.ts` holds the present check, the state conversion, the requests, and the hook `useDesktopFrame`.
- The page draws the compact bar only if three conditions are true.
  The option is on, the window is not fullscreen, and the layout is not the phone layout.
- In the phone layout the shell brings the native bar back, and the option stays on.
- `App.tsx` sets the root attribute `data-win-frame="compact"` and shows `WindowControls` at the end of the header.
- `web/src/theme.css` makes the header a drag area, gives the clickable parts in it `app-region: no-drag`, and styles the three buttons. Each button is 20 px by 32 px (46 px by 32 px before 151-15). The close button turns red on hover.
- `ProfilePanel.tsx` shows the check box only in the Windows app.

Decisions from the owner:

1. The window buttons merge into the page header. The alternative was a thin strip that the shell draws above the header.
2. The option is in the chalk settings, under appearance. The app stores it on the computer, not on the server.
3. This reverses decision 1 of 151-12 in one case. 151-12 rejected a frameless bar that the page draws. The compact bar is now available as an option. In 151-13 the tinted native bar of 151-12 stays the default. Slice 151-14 changed this.

Measured in the virtual machine (Windows 11 ARM64, 150 % scale), with real mouse input:

- A drag on the header moves the window.
- A double-click on the header maximizes and restores the window.
- A right-click on the header opens the system menu.
- A drag on the top edge resizes the window.
- The maximize button of the page toggles the state, and its glyph changes.
- In a narrow window (phone layout) the native bar comes back, and the option stays on.
- F11 turns fullscreen on and off, and the state stays right.
- The option survives a restart of the app.
- The default is off in 151-13. Slice 151-14 changed it.
- In compact mode the header starts at the top of the window. The shell has no title bar, and the header has a smaller vertical padding (`var(--chalk-s1)`) and centers its items.

Open:

- The snap layout menu of Windows does not appear when the pointer is on the maximize button of the page. Win+Z and a drag to the top of the screen still work.
- The look with the "full width" layout preference off is not checked. The column is centered, so the buttons sit at the edge of the column and not at the corner of the window.
- A check on Windows 10 and on real hardware.

## Result of 151-14

Status: built and measured in the Windows 11 ARM64 virtual machine on 9 December 2026.
The test runner passes 153 of 153 tests.
The web client passes 2256 of 2256 tests, with one new test for a claim before the first state.

Problem:

- The owner asked for the compact title bar to be the default, with a check box in the appearance settings to turn it off.
- The shell of 151-13 assumed that the page could show the compact bar from the start (`frameActive = true`).
- Screens without the chalk header have no window buttons and no drag area. They are sign-in, signup, identity setup, migration, the server pin wall, and admin.
- With the bar on by default, the window on these screens had no buttons and no drag area.

Design:

- `FrameOption.Compact` counts a missing value, or a value that is not a boolean, as on. Only a stored `false` is off.
- `MainForm.frameActive` starts false. `OnNavigationStarting` clears it and calls `ApplyFrame` for each in-app navigation, so each new page load starts with the native title bar.
- The page claims the frame only while the chalk header is on screen. The component `FrameClaim` in `WindowControls.tsx` is in the header. It sends `active = !isMobile`, and it sends `active = false` when it unmounts.
- `FrameClaim` replaces the effect in `App.tsx` that sent the layout.
- In `desktop-frame.ts`, `activeNow` starts false, like the shell.
- In `desktop-frame.ts`, `compactNow` is null until the first state of the shell arrives. `setFrameActive` sends nothing before that.
- The new export `noteFrameState` stores the option of a state. The first state also sends a claim that came before it.

Decision from the owner:

- The compact title bar is on by default. A user who turned it off keeps it off, because the shell stores the `false`.

Race that this slice fixes:

- Before, `compactNow` started as false. A layout change before the first state of the shell, for example an app start in a narrow window, sent `set(false, ...)`.
- The shell stored that false, and the option turned off without a choice of the user.
- Now the page sends nothing until it knows the option.

Measured in the virtual machine, with the debug app and a local chalkd:

- With no stored option, a start opens with the compact bar and the buttons in the header.
- A page reload keeps the compact bar.
- Turning the option off and on through the bridge works.
- A sign-out shows the sign-in screen with the native tinted title bar and its own minimize, maximize, and close buttons.
- A new sign-in brings back the compact bar.
- A hash change, a `history.pushState` call, and a back step in the page keep the compact bar and the header buttons. WebView2 does not raise `NavigationStarting` for a same-document navigation, so only a new page load drops the claim.

Open:

- A check on Windows 10 and on real hardware.
- The identity setup and admin screens are not checked one by one. They follow the same rule: no header, no claim.
- The open items of 151-13b stay open.

## Result of 151-15

Status: built and measured in the Windows 11 ARM64 virtual machine at 150% scale on 10 December 2026.
The web client passes 2268 of 2268 tests.
Only `web/src/theme.css` changed. The app loads the page from the server, so the shell has no change.

Problem:

- The three window buttons of the compact title bar took 138 px at the right end of the header.
- The compact header had less padding than the header on the other platforms, so it was lower.
- The season scene (phase 129) shows in the middle of the header and needs the normal height.

Design:

- `.chalk-window-control` is 20 px wide, with 5 px on each side of the 10 px glyph. The height stays 32 px. The three buttons take 60 px.
- The owner tried two other sizes first. A size of 28 px by 28 px left too much gap between the buttons. A size of 20 px by 24 px sat too low.
- The owner accepted the smaller click target.
- `.chalk-window-controls` has a margin of `--chalk-s2` to the left, so the gap to the user menu is 8 px and not 12 px.
- The rule for `.chalk-header` in the compact frame no longer sets `padding-top` and `padding-bottom`. The header has the normal padding, as in the macOS app and in the browser.
- The buttons sit at the vertical center of the taller header.
- The hover colors, the red close hover, the glyphs, and the negative right margin that reaches the window edge do not change.
- The 4 px resize edge of the shell does not change.

Measured in the virtual machine:

- The owner ran the app with the Christmas season scene in the header and accepted the result.

Open:

- A check on Windows 10 and on real hardware.
- A check in the full-width layout.
- The snap layout menu on the maximize button stays open, as in 151-13b.

## Result of 151-8

Status: built. 125 tests pass in the Windows 11 ARM64 virtual machine, in Release and in Debug, with `-warnaserror`.

The slice is the update core in `windows/chalk/Update/`.
It has no user interface. Slice 151-9 added that.

- `Ed25519.cs` is a verifier and a signer written for this project, as RFC 8032 describes them, with `BigInteger`. .NET 10 has no Ed25519, and no package was added.
- `ReleaseRules.cs` has the parser of `SHA256SUMS.desktop` and the archive names. It follows `desktop/src/selfupdate/verify.ts`.
- `UpdateLayout.cs` has the disk layout of the Electron updater: the folder `<root>/chalk-<v>/` and the marker `.ready`.
  The cleanup keeps the running version and the highest older version. It removes the rejected version.
- `Updater.cs` has the order of `Prepare`.
  After the unpack, `FileVersion` of the new `chalk.exe` must be `<v>.0`.
- `SignerCheck.cs` has the Authenticode rule. If the running exe is signed, the new exe must be signed by the same certificate.
  A self-signed certificate with an untrusted root counts as intact.
  The measurement in the virtual machine: an intact self-signed file gave `untrusted-root`, and one changed byte gave `HashMismatch`.
  A new signing certificate means that users install one release by hand.

Tests in `windows/chalk.Tests/UpdateTests.cs`:

- The RFC 8032 vector 1, for the check and for the signature.
- The OpenSSL interop vector.
- The vector of the real release key.
- The key pin in C#, and `desktop/src/selfupdate/key-windows.test.ts` for the pin in `desktop/`.
- A tampered archive, a wrong key, and no key.
- A zip entry outside the folder, a missing `chalk.exe`, and a refused exe.
- An Electron one-folder zip that the code hoists.
- The layout and the cleanup.
- The signer rules, a signed runtime DLL that reads as intact, and a changed copy that reads as broken.

The paperwork of this slice came with slice 151-9.

## Result of 151-9

Status: built. The slice is the user interface of the update, the hand-over, the rollback, and the import of servers.
Files: `Update/UpdateController.cs`, `Update/ElectronConfig.cs`, `Tray.cs`, `AppIdentity.cs`, `ShellContext.cs`, `SingleInstance.cs`, `Program.cs`, and `windows/chalk.Tests/UpdateUiTests.cs`.

- The tray menu has one of these entries: **Restart to update to X**, **Update to X…**, or **Check for updates…**. It also has **Roll back to the previous version…**.
- The first check runs 20 s after the start. Then a check runs every 24 h.
- The dialogs are TaskDialog dialogs, as on the Mac.
  The notified versions and the skipped versions are in `settings.json`.
- The hand-over does these steps:
  1. It retargets the Start menu shortcut. It also retargets the desktop shortcut and the taskbar pin, if they exist.
  2. It releases the claim of the single instance.
  3. It starts the new `chalk.exe` in its folder.
  4. It quits.
- The rollback records the skipped version.
  If the previous folder is the Electron app, it also writes `skippedVersion` and `notifiedVersion` into `%APPDATA%\chalk-desktop\desktop.json`.
  The Electron app then does not offer that version again, and it removes its folder at its start.
- The import of the Electron server list runs once. It puts the last server first. It runs only into an empty list, and a Release build drops http addresses.
- Three overrides exist in Debug builds only: `CHALK_UPDATE_API`, `CHALK_UPDATE_BASE`, and `CHALK_UPDATE_KEY`. Release builds do not contain them.
- A build with a version that is not plain, such as `0.0.0-dev`, never checks.

Checked in the virtual machine on 8 December 2026.
Two Debug single-file builds, 0.15.0 and 0.15.1, ran against a fake release.
A throwaway Ed25519 key signed the release, and the dev box served it.

- Version 0.15.0 found 0.15.1 after 20 s. It got the sums, the signature, and the zip, and it checked them.
  It unpacked to `chalk-0.15.1` with `.ready` and showed the "ready to install" dialog.
- **Restart now** handed over to 0.15.1. The shortcut changed its target, and the page opened with the user still signed in. Version 0.15.1 did not offer itself again.
- The owner then used **Roll back to the previous version…**. Version 0.15.0 started and recorded `skipped=0.15.1`. The shortcut pointed back, and `chalk-0.15.1` was removed at that start.

Not tested:

- The import of servers from a real `desktop.json`. The virtual machine has none.
- A rollback into an Electron folder.
- A download from GitHub itself.
- A signed release.

These items belong to the rehearsal release (see "Open: rehearsal").

## Result of 151-10

Status: built in code and measured in the virtual machine. The rehearsal release from a real tag is open.
A parity review compared every Electron capability on Windows with the native app.
The owner chose to close three gaps in this slice and to leave the rest open.
Files: `MainForm.cs`, `PageRecovery.cs`, `ServerList.cs`, `ShellBridge.cs`, `ShellContext.cs`, `Bridge/bridge.js`, and the tests in `windows/chalk.Tests/` (`ParityTests.cs`, `PageTests.cs`, `ServerListTests.cs`).

Closed gaps:

- Start. The app opens the server that was opened last, as Electron does. Before, it showed the server screen if two or more servers were saved.
- If the app cannot reach the server after the page has loaded, it returns to the server screen. The causes are connection, DNS, timeout, and certificate errors. The screen says "Could not reach *host* (*status*)." and the server stays in the list. Electron returns to its picker in the same case. Other failures, such as a cancelled navigation (an external link) or an unknown error, keep the page. Before the first load, the rule is unchanged.
- Fullscreen and keys:
  - F11 switches a borderless full-screen window.
  - The Fullscreen API of the page fills the screen, for example the full screen button of the call stage.
  - WebView2 leaves Escape in page fullscreen to the host, so `bridge.js` calls `document.exitFullscreen`.
  - Ctrl+Q quits. It matches the typed letter and not the physical key, so Ctrl+A on an AZERTY keyboard still selects all.
  - The window size and position are saved after each move, resize, and maximize, and not only at close. Nothing is saved while the window is minimized or in fullscreen.

Open gaps. These are accepted differences or later work, not bugs:

- The Electron settings close-to-tray and the update-check choice do not carry over. The native app has no update-check toggle, and Electron has one on its server page. The window bounds and `notifiedVersion` are not imported either.
- The native app has no menu bar and no About dialog. The version shows on the server screen and in the tray tooltip.
- The main page shows the right-click menu of WebView2. Electron showed none.
- Printing is not measured: Ctrl+P, and the print of the recovery phrase in a child window.
- The server list holds 20 servers at most, and Electron has no limit. A Release build drops http addresses, also on import, and Electron allows http to loopback.

Gains of the native app over Electron:

- The unread count on the taskbar icon.
- Crash recovery.
- A check of the server before it is saved.
- Saved zoom and maximized state.
- The item Switch server in the user menu of the page.

Measured on 8 December 2026 in the Windows 11 ARM64 virtual machine, over CDP:

- F11 switched fullscreen on and off.
- Page fullscreen came on, and Escape turned it off.
- Ctrl+Q quit the app.
- With chalkd stopped, a reload showed the server screen with "Could not reach localhost (ConnectionReset)."
- 128 tests pass (Release, `-warnaserror`).

Not seen in the app: the start rule. Tests cover it.

## Result of 151-7

Status: built. The package script ran in the virtual machine on 8 December 2026. The job `native-windows` ran on GitHub for the release v0.15.0. It built and tested the app, and it signed both exes.

Decisions from the owner on 8 December 2026:

- The Electron Windows build leaves the release in 151-7. The plan had this in 151-10. The next release ships the native app under the names of the Electron archives.
  Installed Electron Windows apps then update to it through their own updater.
- The owner sets the secrets `WIN_SIGN_PFX_B64` and `WIN_SIGN_PFX_PASSWORD`. `tools/make-signing-cert.sh` prints the `gh secret set` lines. The owner did this on 8 December 2026.
- The owner was told that the native app has no self-update and no import of the Electron server list before slice 151-9. The recommendation was to hold the next release until then. Slice 151-9 built both (see "Open: rehearsal").

What the slice changed:

- `release.yml`: the Electron matrix has only Linux. The Windows row, the Windows case of Package, the step Sign (windows), and the step Archive (windows) are gone.
- `release.yml`: the new job `native-windows` runs on the same gate as the other desktop jobs. It builds `windows/chalk.Tests` in Release with `-warnaserror` and runs the tests. It publishes `windows/chalk` for `win-x64` and `win-arm64` as a self-contained single file, with the version from the tag.
- The step Sign runs only if the secret `WIN_SIGN_PFX_B64` exists. It uses the flow of the old Electron step:
  - A timestamp from DigiCert, and then from Sectigo.
  - A fallback with no timestamp.
  - `verify /pa`.
  - The certificate in `Root` and `TrustedPublisher` on the runner.
  - `chalk-codesign.cer` next to each `chalk.exe`.
- If the secret is missing, the step Unsigned writes a workflow warning.
- The job packages with `tools/windows-native-package.sh` and uploads the artifact `desktop-windows`. That name is the one of the old Electron Windows leg, so the download `desktop-*` of the release job collects it.
- The job `release` needs `native-windows`. Its `DESKTOP` expression has a third term, so all three desktop jobs must end with the same result.
- `tools/windows-native-package.sh <version> <publish-dir> <out-dir>` checks, for each architecture, that `chalk.exe` exists and that its PE machine field is right (`8664` or `aa64`). It also checks that the folder holds only `chalk.exe` and `chalk-codesign.cer`, and that `FileVersion` is `<version>.0`. With `SIGNED=true` it also needs a `Valid` Authenticode status and the `.cer` file. It zips the folder flat. The Electron updater checks `chalk.exe` after it unpacks the zip, and it hoists only a single top folder. It needs `pwsh` (PowerShell 7 writes zip entries with forward slashes) and `od`.
- `ci.yml`: the new job `windows` builds with `-warnaserror` and runs the tests. It has `continue-on-error` and runs on manual dispatch, like every job in that file.
- `tools/desktop-changed.sh` compares `windows/` and `tools/windows-native-package.sh`.

Signing finding: the secrets `WIN_SIGN_PFX_B64` and `WIN_SIGN_PFX_PASSWORD` never existed when this slice was built. Every Electron Windows zip up to then was unsigned, because the step Sign skipped itself. `chalk-codesign.cer` was not in those zips, although the README and the release notes said it was. The owner set the secrets on 8 December 2026 (see "Open: rehearsal").

Measured in the virtual machine with the version 9.9.9:

- Both zips were written. The `arm64` zip is 51.2 MB and the `x64` zip is 53.2 MB. Each holds only `chalk.exe`. The `arm64` exe is 57.6 MB.
- The script failed as intended in six cases:
  - A wrong version.
  - An `arm64` exe in the `x64` folder.
  - An extra file.
  - An unsigned exe with `SIGNED=true`.
  - A bad version string.
  - Wrong usage (exit code 2).

The job `native-windows` ran on GitHub for the release v0.15.0, and it signed both exes. The first run of the steps Sign and Package therefore happened on that tag.

## Open: rehearsal

The release hold of slice 151-7 is over. Slice 151-9 built the self-update and the import of the server list of the Electron app. Then v0.15.0 shipped the native app on 8 December 2026.
The rehearsal of the update paths is still open.

Signing: the owner set the GitHub secrets `WIN_SIGN_PFX_B64` and `WIN_SIGN_PFX_PASSWORD` on 8 December 2026. They came from `tools/make-signing-cert.sh`.
The job `native-windows` signed both exes of v0.15.0.
The signer rule of slice 151-8 applies to every later update.
The certificate is self-signed. SmartScreen can still warn, because it checks the reputation of the download.

Open: the rehearsal of the update paths with a real release on GitHub. The first item below is done. It covers these items:

1. Done: the first run of the job `native-windows` on a tag, with signing (v0.15.0).
2. A download from GitHub itself.
3. The update from the Electron app to the native app.
4. The update from one native version to another.
5. A rollback.
6. The import of servers from a real `desktop.json`.
7. A rollback into an Electron folder.

## Paperwork

- `docs/tags.md` has the line `#windows` for phase 151.
- `docs/phase-log.md` has the in-progress row for phase 151. It says that slices 151-1 to 151-15 are built.
- `docs/open-items.md` lists phase 151 under "Next candidates".
- `docs/phases/PHASE-138-MACOS.md` now says that Electron stays for Linux, and that phase 151 replaces it on Windows.
- `CHANGELOG.md` has one entry for the native app, from slice 151-7. Slice 151-9 changed that entry: the app updates itself and takes over the server list. Slice 151-8 has none. Slice 151-6b has one entry, because the web client changed. Slice 151-6c has none. Slice 151-6d has one entry, because the web client changed. Slice 151-6e has two entries: one added and one fixed. Slice 151-10 has four entries under Added. Slice 151-4b has two entries: one fixed and one added. Slice 151-11 has none, because users see no change. Slice 151-12 has one entry under Added. Slices 151-13 and 151-13b have one entry under Added. Slice 151-14 has two entries: one changed and one fixed. Slice 151-15 has one entry under Changed.
- Slice 151-4b gave `docs/phases/PHASE-122-MICSWAP.md` and its entry in `docs/open-items.md` the Windows test result.

## Verification

For each slice:

- The full chain of `CLAUDE.md`, when `web/` or the workflows change: `go build ./...`, `go vet ./...`, `gofmt -l .`, `go test ./...`, `npx tsc --noEmit`, `node test.mjs`, and `node build.mjs`.
- `npm test` in `desktop/`, when the key pin or the `DESKTOP` logic changes.
- On the Windows machine: `dotnet build -warnaserror`, the test runner with zero failures, and `dotnet publish` for both architectures.
- By hand with the owner: the checklist of 151-1, and then the behavior of each slice in the running app against the dev server.

The rehearsal of the update paths with a real release on GitHub is still open.
The Electron app updates to the native app, the native app updates to a later build, and a rollback works.
