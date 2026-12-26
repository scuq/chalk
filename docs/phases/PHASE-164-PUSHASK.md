# Phase 164 — pushask: push is on by default in the iOS app

In the iOS app, this phase asks for notification permission after the first sign-in. If the user allows it, the device gets direct-message pushes. This document is the plan and the slice record.

**Status:** built, 164-1, ships in v0.16.3 (2026-12-26). The device checks below are open.
**Tags:** `#push` → `tools/where.sh -g push`

## The problem

Phase 65 made push opt-in for each login session. Phase 136 kept that rule in the iOS app. A user who installs the app gets no push until they find the push switch in Settings > notifications and turn it on. Most users do not do this, so they miss direct messages while the app is closed.

## The design

The iOS app is the only client that has the `chalkPush` WebKit bridge. The page uses this bridge as the test for "inside the iOS app". The macOS app and the browsers have no such bridge, so they keep the opt-in of phase 65. The reason is the shared browser: a new account on a shared browser must not inherit the opt-in of the previous account.

After each welcome, `reconcileNativePush` in `web/src/notify/ios-push.ts` handles a session with no APNs row. The page asks the app with `prompt: true`, and uploads the registration with the scope `dms` (`NATIVE_AUTO_SCOPE`), if all of these are true:

- The server offers APNs: `enabled` is true and `apns_topic` is set.
- The session has no row.
- The device opt-out flag is not set.
- The automatic register did not run yet in this page load.

`planNativeAuto` is the pure function that holds these conditions.

iOS shows its permission prompt only while the user has not decided. These cases follow:

- If the user allowed push before, the app answers with a registration and shows no prompt.
- If the user refused, the app answers "denied" and the page does nothing.
- iOS asks only once, so the user gets no repeated prompt.

The variable `autoTried` limits the automatic register to one run in each page load. A reconnect does not ask again, for example after a refusal or a timeout.

The device opt-out flag is the localStorage key `chalk.push.ios.optout` with the value "1" (`NATIVE_OPT_OUT_KEY`). The push switch in Settings > notifications sets the flag when the user turns push off in the app. The switch clears the flag when the user turns push on. The flag belongs to the device and not to an account. A second account on the same device gets no automatic prompt, but can turn push on with the switch. This is accepted for a personal device.

The operator switch still applies. If push is off on the server (`CHALK_PUSH_ENABLED`, `chalkctl push enable`), the page asks nothing.

The change needs no native code and no new app build. The bridge already accepted `register` with `prompt: true` from the page. The change ships with the server, because `chalkd` embeds the web bundle. The app build 0.16.2 works with it.

## Rejected

- A native prompt when the app starts. It needs a new app build. It asks before the user signs in. The page owns the time of the request.
- Default on in browsers. The shared-browser reason above.
- Rows on the server. The server has no device token, and the client owns the decision.
- The scope "all" as the default. Direct messages only is the existing default scope, and channel messages would send many pushes.

## Slices

- 164-1 (built, 2026-12-26): `planNativeAuto`, the opt-out flag, the automatic register in `reconcileNativePush`, and the flag calls in the push switch of `web/src/components/PushSettings.tsx`. Six tests with the tag `164-1:` are at the end of `web/src/notify/ios-push.test.ts`: the planner, the flag, and three ordered reconcile tests. The reconcile tests use a fake bridge and a fake client.

## Manual checklist, open

Run each check on a real iPhone.

1. On a fresh install, sign in. The iOS permission prompt appears after the first sign-in. Select Allow. A direct message to this user arrives as a push.
2. On a fresh install, select Don't Allow. The prompt does not appear again after a reconnect or after the app starts again.
3. Turn the push switch off in Settings > notifications. Sign out, and sign in. The prompt does not appear, and the session has no row.
4. Turn the push switch on again. This clears the flag. Sign out, and sign in. The session has a row, with no prompt.
5. Use a server that has push turned off. The prompt does not appear.
6. Sign in on the App Review instance (phase 139). The prompt appears after the reviewer signs in.

## Open points

- The flag belongs to the device. A second account on the same device gets no automatic prompt. See "The design".
- The scope after the automatic register is `dms`. The user changes it with the scope select.
