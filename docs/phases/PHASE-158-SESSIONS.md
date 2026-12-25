# Phase 158 — sessions: a browser in use stays signed in

This phase makes a browser that you use stay signed in for up to one year from sign-in. A device that you do not use for 30 days is still signed out. This document is the plan and the slice record.

**Status:** built, 158-1. It ships in v0.15.12 (25 December 2026). The browser and app checks are open. Slice 158-2 is planned.
**Tags:** `#auth` → `tools/where.sh -g auth`

## The problem

The server holds two limits for a session. The sliding limit, `SessionTTL`, is 30 days from the last use. The absolute limit, `SessionMaxLifetime`, is a cap from sign-in. Phase 81-1 added the cap, at 90 days, for audit finding H-03.

Neither limit reached the browser. The server set the session cookie one time, at sign-in, with a `Max-Age` of 30 days. It never sent the cookie again. After 30 days the browser deleted the cookie, even when the user used chalk every day. The server-side slide and the cap had no effect on this.

## The design

- `SessionMaxLifetime` is now 365 days. `SessionTTL` is unchanged.
- `TouchSession` returns a `Touched` value with the `last_used_at` and `expires_at` that the `UPDATE ... RETURNING` wrote. The two values are the same ones that the row holds.
- `ResolveSession` takes an `http.ResponseWriter`, which can be nil. After a successful touch, it calls `setSessionCookie` with the new expiry if `cookieRefreshDue` is true. `RequireSession` passes its writer.
- `cookieRefreshDue` is true for the first request in each 24-hour window (`cookieRefreshWindow`). The windows start at `created_at`. The test compares the integer part of (`used` − `created`) / 24 hours with the same value for the previous `last_used_at`. No new column is necessary, and no migration.
- `internal/server/ws.go` passes a nil writer. The socket is already accepted when the session resolves, so the response cannot carry a cookie.
- Every sign-in still needs the password and a TOTP code. This phase does not change that.

The result: a browser in use stays signed in for up to one year from sign-in. A device that stays unused for 30 days is signed out.

## The trade-off

The owner accepted this: a stolen session that the thief keeps in use now lives up to one year, not 90 days.

These controls are still in place:

- A password change revokes all other sessions (81-1, v0.7.5).
- Rotation of a factor needs the password and a live code (81-2).
- A session cannot replace the identity (142).

One gap remains. No screen lists the sessions, and no button signs out every device. The only way to end a stolen session is to change the password. Slice 158-2 plans to close this gap.

## What was rejected

- Raise the cap only. In a browser this changes nothing, because the cookie still ends at 30 days.
- Set the cookie on every response. This adds a header to every API response and gives no gain over one refresh each day.
- Add a `cookie_refreshed_at` column. This needs a migration. The window rule from `created_at` needs none.

## Known limits

- A tab that talks only over the WebSocket and makes no REST request does not refresh the cookie. The SPA calls `/api/auth/me` on every load, so a reload refreshes it.
- This limit was already present and is not fixed here. When the session expires in an open tab, the WebSocket closes with 1008 "session expired". The client does not try to reconnect, and it does not show the login screen.

## Slices

1. 158-1 (built, server): the 365-day cap, `TouchSession` that returns `Touched`, and the cookie refresh in `ResolveSession`. The code is in `internal/store/sessions.go`, `internal/auth/sessions.go`, and `internal/server/ws.go`. The tests are `TestCookieRefreshDue` in `internal/auth/sessions_test.go`, `TestSessionCookieRefreshesOncePerWindow` in `internal/auth/session_refresh_test.go`, and `TestSessionTouchCapsAtMaxLifetime` in `test/integration/store_phase81_test.go`.
2. 158-2 (planned): a list of the sessions of the user, and a "sign out everywhere" action.

## Manual checks

All checks are open.

1. In a real browser, sign in. Use chalk one day later. The expiry of the session cookie moves forward.
2. In the same browser, make a second request on the same day. The expiry does not change.
3. Leave a device unused for 30 days. The next visit shows the login screen.
4. In the desktop apps and the iOS app, use chalk across a day boundary. The app keeps the refreshed cookie after a restart.
