# Phase 141 — servers: several servers for each user in the native shells

A plan to let one user keep several chalk servers in the iOS app, the macOS app, and the Electron app.
One server is active at a time, and the others are muted.
The design was written on 18 November 2026.

**Status: in progress.** Slice 141-1 is built (2026-11-18). The device checks of 141-1 are open. Slice 141-5 is built (approved by the owner on 1 December 2026). Slices 141-2 to 141-4 are not started.
**Tag:** `#servers` and `#ios` → `tools/where.sh -g servers` (this file, `ios/Shared/ServerList.swift`, `ios/Shared/ServerProbe.swift`, `ios/Shared/ShellBridge.swift`, `web/src/ios-shell.ts`, and the user menu in `web/src/components/StatusBar.tsx`).

Decisions from the owner (18 November 2026):

- The iOS Settings toggle **Choose server on next launch** (phase 136-2) goes away.
- Start rule: with one remembered server, the app opens it directly. With none or with several, the app shows the server screen. The screen lists the servers, the most recent first, above the address field.
- A tap on a server opens it. The × on a row forgets it.
- Inside a server, the user menu of chalk (`StatusBar`) has a **switch server** item. The item shows only when the page runs in an app that offers the native `chalkShell` bridge. It opens the native server screen.
- Muted means: an inactive server has no push registration for the device.
- The clients are iOS, macOS, and Electron. The browser and the PWA stay at one server for each tab, as phase 88 records.

---

## Problem

Phase 136 gave the iOS app one server.
To change it, the user had to find a toggle in the iOS Settings and restart the app.
The Electron app already keeps a server list (`desktop/src/config.ts`), but the iOS app and the macOS app do not.
A user who has an account on more than one chalk server has no quick way to move between them in an app.

## Design

### The list

`ServerList` in `ios/Shared/ServerList.swift` is the list of servers that the user opened.
It is plain Swift with no UI, so the macOS app can use it.

- Each entry is an origin that `ServerAddress.normalize` accepts. The list ignores any other URL.
- A server that the user opens moves to the front. A new server goes to the front, and the list drops the oldest entry above 20.
- `UserDefaults` holds the list as an array of URL strings, key `servers`.
- `load` migrates the old data. If there is no list, the single server of 136-2 (key `server`) becomes the only entry. `load` then removes the keys `server` and `choose_server`.

`AppModel` holds the list. At start, it sets `server` to `startServer`.
`startServer` is the only server of a list with one entry, and nil for any other list.
If `server` is nil, `ContentView` shows `ServerScreen`.

### The server screen

If the list has entries, `ServerScreen` shows a `servers` block above the address field.
Each row has the host, with the port if the origin has one, and a × button.
The label of the address field changes from `server address` to `add a server`.
A tap opens the server with `open`. A typed address that `ServerAddress.normalize` accepts first goes through the server check of slice 141-5. `open` runs only if the answer is chalk.

The × button removes the entry from the list only.
It clears no cookie and no stored data of that server.

### The switch

The page asks for the server screen through the `chalkShell` bridge:

- Page to app: `window.webkit.messageHandlers.chalkShell.postMessage({op: "switchServer"})` with a reply. The handler is `ShellBridge` in `ios/Shared/ShellBridge.swift`. It follows the pattern of `PushBridge`.
- The handler answers only the main frame of the server origin. It refuses other frames with the error "refused", and unknown requests with "unknown request".
- The handler replies true to `switchServer`, and then calls `AppModel.chooseServer`. That sets `server` to nil, and SwiftUI shows the server screen.
- Page side: `nativeShellBridge` in `web/src/ios-shell.ts` finds the handler by its shape, and `requestServerSwitch` sends the request. `App.tsx` gives `StatusBar` the `onSwitchServer` prop only if `nativeShellBridge` finds a handler.
- The item has the test id `status-user-menu-switch-server`.

### The signed-out screens

After a logout, the user menu is gone, so the sign-in form needs its own way to show and to change the server.
`ServerLine` in `web/src/auth/ServerLine.tsx` is the last child in the card of these screens:

- `PasswordLoginScreen.tsx`, in all three modes: credentials, TOTP, and passkey.
- `SignupWizardScreen.tsx`.
- The main form of `RecoveryResetScreen.tsx`.

The line shows `server` and `window.location.host`. It shows on every client, also in a browser.
If the `chalkShell` bridge exists, the line adds ` · switch server`, which calls `requestServerSwitch`.
The test ids are `auth-server` and `auth-switch-server`. The rule `.chalk-auth-server-host` in `web/src/theme.css` lets a long host break at any character.
The line is not on `RecoveryScreen` (the phrase screen after signup) and not on the TOTP-enroll branch of `RecoveryResetScreen.tsx`.

The handler name is generic on purpose.
Slice 138-2a adds a handler with the same name to the macOS app.

## Rejected

- A native button in a top corner. It would cover the clock and the battery, or the header buttons of chalk.
- A long-press gesture on the status bar. Nobody can see it, and 136-2 already rejected a gesture.
- A permanent native top bar. It costs height on every screen.
- Always starting on the list. With one server, it adds a tap to every start.
- Silent pushes with a badge only, for muted servers. This needs a server identity in the push payload, a server change on every server, and a new rule in the notification extension.

## Known limits

- The web view uses the default persistent data store, and all servers share it. Cookies and storage belong to one origin each, so each server keeps its own session. Two servers on one host with different ports share cookies.
- The device has one push key pair for all servers.
- A server that has no team APNs key in its configuration sends no native push, whatever the app does. See 136-4.
- Forgetting a server removes it from the list only. The session cookie of that server stays in the data store.

## Slices

| Slice | Content | Status |
| --- | --- | --- |
| 141-1 | iOS server list, the list on the server screen, the **switch server** item, the `chalkShell` bridge, and removal of the Settings toggle. | built, 2026-11-18. Device checks open. |
| 141-2 | iOS mute on switch. Before the switch, the page sends `push_unsubscribe` on the old server and sets the badge to 0. The page remembers that the switch muted the server, so the next connect to it registers push again. The app drops a pending notification tap on a switch. | not started |
| 141-3 | macOS: mute on switch. The server list exists on macOS through the shared code, and slice 138-2a adds the `chalkShell` handler. | not started |
| 141-4 | Electron: mute on switch for its existing server list. | not started |
| 141-5 | iOS server check: the app checks that an address is a chalk server before it saves the address. It also checks a server each time its page opens. | built, 2026-12-01. Some checks not run. |

Notes on 141-2:

- Today `reconcileNativePush` does not register push again after an unsubscribe. The slice must change this.
- `PushOpenRouter` keeps `pending` across `attach`. The slice must clear it on a switch.

## Slice record: 141-1

### What was built

- `ios/Shared/ServerList.swift` is new: `ServerList` and the `URL.serverLabel` property.
- `ios/Shared/AppModel.swift` holds a `ServerList`, and has `open` and `forget`. The properties `lastServer` and the function `applySettingsToggle` are gone.
- `ios/Shared/ServerScreen.swift` shows the list. The field no longer fills itself with the last server.
- `ios/chalk/ContentView.swift` passes `onSwitchServer` to the web view. It no longer reads the scene phase.
- `ios/chalk/ShellBridge.swift` is new: `ShellRequest` and `ShellBridge`. Slice 138-2a moved it to `ios/Shared/ShellBridge.swift`.
- `ios/chalk/ChalkWebView.swift` adds the `chalkShell` handler next to `chalkPush`.
- `ios/chalk/Settings.bundle/Root.plist` is removed.
- `web/src/ios-shell.ts` has `SHELL_HANDLER`, `nativeShellBridge`, and `requestServerSwitch`.
- `web/src/components/StatusBar.tsx` has the `onSwitchServer` prop and the **switch server** item. `web/src/components/App.tsx` sets the prop.
- `web/src/auth/ServerLine.tsx` is new, with the rule `.chalk-auth-server-host` in `web/src/theme.css`.
- `AppModel.open` does nothing if `ServerAddress.normalize` rejects the address.

### Tests

- `ios/chalkTests/ServerListTests.swift` is new, with 10 tests. Slice 138-2a moved it to `ios/SharedTests/ServerListTests.swift`. The tests cover:
  - The order, the duplicate rule, the address rule, and the limit of 20.
  - `forget`, `startServer`, and the migration of 136-2.
  - Saving and loading, `AppModel`, and `ShellRequest`.
- `web/src/ios-shell.test.ts` has two new tests: one for `nativeShellBridge` and one for `requestServerSwitch`.

### Checks done

- The iOS simulator build passed. `xcodebuild test` passed with 41 tests in 9 suites, including the 10 new tests. The owner ran both on the Mac over SSH, with ad-hoc signing (`CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM=`).
- The web suite passed with 2060 tests. `tsc` and the build are clean.

### Open checklist

The owner has not checked these on a device. Use an iPhone with the app:

1. Start with one remembered server. The app must open it with no server screen.
2. In the user menu, select **switch server**. The server screen must show.
3. Add a second server. The page of the second server must load.
4. Select **switch server** again. The list must show both servers, the most recent first.
5. Select the first server in the list. It must open, and it must move to the top of the list.
6. Select × on a row. The row must go. If the list is empty after that, the next start must show the server screen with the field **server address**.
7. Update from a build of 136-2 that has one remembered server. The list must show that server, and the app must open it directly.
8. Open the same server in a browser. The user menu must have no **switch server** item.
9. Look at the server screen with a list of several servers, and with one long host name. The rows must fit, and the × must be easy to hit.
10. Start a call, and then select **switch server**. Unknown: what the call does. The switch removes the web view.
11. Sign out. The sign-in screen must show `server` and the host. In the app, select **switch server** there. The server list must show.
12. Open the sign-up screen and the recovery reset screen. Each must show the host. In the app, each must have **switch server**.
13. In a browser, open the sign-in screen. It must show the host and no **switch server** link.
14. Open the iOS Settings page of the app. The toggle **Choose server on next launch** must not show.

### Open points

- The comment in `ShellBridge` says that the action runs in a new task so that the reply is not held back. The code does not prove that the reply reaches the page before SwiftUI removes the web view. Check 2 shows it.
- Slices 141-2 to 141-4 are not started. Until 141-2 ships, a switch does not mute the old server.
- A server with an older chalk has no **switch server** item and no link. An app with only that server has no way back to the server screen, except a load failure. A Home Screen quick action is a candidate. It is not decided.

## Slice record: 141-5

### Problem

The app saved any address that `ServerAddress.normalize` accepted.
If the address was a site that is not chalk, the page loaded, and the user had no exit.
A single saved server opened again at each start.
The owner found this on the Mac in the measurement of phase 138-1.
A trace of the code showed the same on iOS.

### Design

- The probe is `GET /api/auth/config`.
  The answer is chalk if the status is 200 and the body is a JSON object with a nonempty string `rp_id` and a Bool `open_registration`.
  Both fields exist since v0.1.0.
- The limits are 64 KiB for the body, 10 s for the request, and 15 s in total.
  The session is ephemeral, stores no cookie, and follows no redirect.
- Statuses 401, 403, 407, 408, 425, 429, and 500 and above mean not available right now.
  Other statuses that are not 200, and a redirect to the same origin, mean no chalk server.
  A redirect to another origin names that origin.
- A typed address: `AppModel.connect` saves nothing unless the answer is chalk.
  The typed text stays, and the button shows "checking…".
  If the user opens a server while the check runs, that server wins over the late answer.
- A server that is open: each time a server page opens (start, tap on a row, and after `connect`), `AppModel.verify` runs in the background.
  Only a definite "no chalk server" returns to the server screen.
  The entry stays in the list, so the user can forget it.
  Offline, timeout, unavailable, and redirect answers do nothing there.
- A page that the web view got: a main-frame response from another origin, a status of 500 and above, or a 4xx on "/" returns to the server screen.
  The entry stays. This includes the 503 maintenance page of Caddy.
- A tunnel or a host that answers 404 while the server is down counts as "no chalk server".

Rejected:

- `/api/server-identity`. It exists only since v0.8.0, and it answers 404 if it is not configured.
- The status alone. Some sites answer 200 to any path.

### What was built

- `ios/Shared/ServerProbe.swift` is new: `ServerAnswer` and `ServerProbe` with `classify`, `pageProblem`, and `ask`.
- `ios/Shared/AppModel.swift`: `connect` is async, and `verify`, `pageRefused`, and `checking` are new. `init` takes the check as a parameter, for tests.
- `ios/Shared/ServerScreen.swift` blocks the button while it checks.
- `ios/chalk/ChalkWebView.swift`, `ios/chalkMac/MacWebView.swift`: `onRefused`, and the response check in `decidePolicyFor navigationResponse`.
- `ios/chalk/ContentView.swift` and `ios/chalkMac/chalkMacApp.swift`: the `.task(id:)` line that calls `verify`.
- `ios/chalkTests/ServerProbeTests.swift` is new. Slice 138-2a moved it to `ios/SharedTests/ServerProbeTests.swift`.

### Limits

- The check prevents mistakes. It is not a security check. A hostile site can imitate the answer. The server pin keeps that job.
- A sign-in proxy that redirects to another host no longer works with the apps.
- Electron has no probe, and this slice does not cover it. Not decided.

### Checks done

- `xcodebuild test` passed with 119 Swift tests in 20 suites, on the simulator. The `chalkMac` Debug build succeeded.
- The Go checks, the web suite (2206 tests), `tsc`, and the build passed.
- A live probe from the simulator: the test server is chalk, `example.com` and `google.com` are no chalk server, and an unknown host is unreachable.
- The app on an iPhone 17 simulator, with one saved server each: `example.com` and `google.com` returned to the list with the message. The test server showed its sign-in page. An unknown host showed the old failure message.

### Open checklist

Not run:

1. A typed address in the UI, by hand.
2. A device.
3. The Mac app.
4. A real 503 maintenance page.
5. A redirect at page load, alone.
6. A call that is open when the page is refused. Unknown: what the call does.

### Open points

- The point of 141-1 about an older chalk did not change. That chalk has no **switch server** item.
  An app with only that server has no way back to the server screen, except a load failure or a refused page.
