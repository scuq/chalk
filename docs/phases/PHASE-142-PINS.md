# Phase 142 — pins: a device id and an identity never change their owner

A fix for four defects in how chalk decides who an account is, and to whom a client gives a channel key.
It started from a report that phase 140 recorded.
The report said that the voice fingerprint check does not use the pin store.
The search that followed found three more defects, and this document records all four.

**Status: in progress.** Slices 142-1, 142-2, 142-3, and 142-5 are built and are not committed. Slice 142-4 is not started.
**Tag:** `#signedwrap` → `tools/where.sh -g signedwrap` (this file, `internal/server/ws.go`, `internal/store/identity_keys.go`, `internal/store/attachments.go`, `internal/store/rotation.go`, `web/src/crypto/channel-crypto.ts`, `web/src/chat/roster-observe.ts`, and `web/src/ws-client.ts`).

This document is local until the fix is released. It describes the defects in full, so do not publish it before the release.

Decisions from the owner (29 November 2026):

- To replace an identity, a user needs the password and a TOTP code. The peers must also confirm the changed key.
- A rotation can leave out a member whose identity is not confirmed. The other members get the new key.
- Rejected: block the whole channel until every member is confirmed. One changed identity would stop a channel for all of its members.

Deviation from the first decision: no client has a flow that replaces an identity.
So the server refuses every replacement now.
The check of the password and the TOTP code belongs to the flow that a later phase builds.

---

## Problem

Chalk gives a channel key to an identity, and it names the sender of a message by the account of a device.
Both rested on facts that a session could change.
Four defects came from that. The defect numbers are D1 to D4.

### D1: a device id moved to the account that named it (critical)

Demonstrated by a test (142-1) and in a browser (`identity-pins.mjs`, on the code before phase 142).

- On `hello`, the server wrote the device row with `ON CONFLICT DO UPDATE`. If the device id existed, the row moved to the account of the new session. The phase 9.6f comment said this was right, because a device id is not a secret.
- Handlers then found the caller through the device row at each request (`lookupUserForDevice`).
- So an account that said `hello` with the device id of another account acted as that account on its open connection. This held after the owner connected again. The test shows it with `publish_identity`.
- A search found the same lookup in 36 other places. Not each of them was run.
- Device ids are sent to other members in voice rooms.
- The attachment upload (`EnsureDeviceForUser`) moved a device row in the same way. The browser test showed that an upload that named the device id of another account was accepted.
- The author of a stored message comes from the device row. So a move also moved the authorship of messages that the device had sent. The browser test showed it: the stored messages of the first account then had the second account as author. A signed message then does not match its sender.

### D2: a session replaced the identity of its account

Demonstrated by a test (142-1).

- A session alone could replace the generation-1 identity of its account. `PutIdentityKey` updated the keys of a stored generation in place.
- A session alone could publish generation 2 with a certificate that nobody checked. The server stores the certificate blind, so only a client can check it.

### D3: clients wrapped channel keys to an unpinned identity

Demonstrated by a test (142-1).

- A client wrapped a channel key to the identity that the server returned. It did not check the pin first. This happened on a handout (`rewrapForMissing`) and on an atomic rotation.
- A member whose identity was replaced got the key. The browser test showed it on the code before phase 142.
- The key-changed notice compares the fingerprint of the stored pin with the last observed one (read in the code). A replaced identity does not change the stored pin, so the notice stayed silent on the wrap path. The browser test showed it: on the code before phase 142, no key-changed warning appeared. Since 142-2, a refused wrap raises the notice.

### D4: the voice fingerprint check accepts a replaced identity

Demonstrated for the native engine. Read in the code for the web engine.

- `native-call.ts` and `call.ts` read the identity of a peer with `fetchIdentity`. They do not use the pin store.
- A test in `native-call.test.ts` shows that the native engine applies an offer that the served key signed, after that key replaced the pinned key. The test is marked `todo` for slice 142-4, so the suite stays green.
- Slice 142-4 is open.

### Unknown

It is unknown if anyone used any of this. The server did not log a device move.

## Design

### Device ids (142-5)

A device id never changes its owner.

- `Store.EnsureDeviceForUser(ctx, deviceID, userID, label)` inserts the row with `ON CONFLICT DO NOTHING`. It then checks that the row belongs to `userID`. If not, it returns `ErrDeviceOwned`.
- On `hello`, `ErrDeviceOwned` closes the connection with code 1008 and the reason "device unavailable". The server logs `security: device_refused` with the device id and the user id.
- On the attachment upload, `ErrDeviceOwned` gives HTTP 403 with the code `device_unavailable`.
- `connUser(conn)` is the only way for a handler to find the caller. It reads the account of the session from the upgrade request, and it does not read the device row.
- `lookupUserForDevice` still exists. `ws.go` uses it for a connection that has no session user, and `avatars_ws.go` uses it to find the uploader of an attachment.
- The client calls `onDeviceRefused` when the close has code 1008 and the reason "device unavailable". `App.tsx` then clears the device id and reloads the page. The reload makes a new device id.
- A guest already got "device unavailable" for a foreign device id (80-9).

### Identities are write-once (142-3)

- `PutIdentityKey` stores the first identity of a user and uses `ON CONFLICT DO NOTHING`. If the same keys arrive again, it succeeds. Each device of the user does this. If other keys arrive, it returns `ErrIdentityExists`.
- `handlePublishIdentity` takes the user from the session, not from the device. For a generation of 2 or more, the only legal request is a re-publish of the active generation with the same keys. The server no longer calls `RotateIdentityKey`.
- Any other request gets the error `identity_exists`.
- `RotateIdentityKey` and its tests stay in the store. A later rotation flow needs them.

### Wrap policy (142-2)

- `wrapTarget(channelID, userID)` in `channel-crypto.ts` is the only way to choose the key for a wrap. It returns the own key for the own user. For another user it returns the key only if the pin is `first_seen`, `pinned`, or `manually_verified`. It returns `"refused"` for a `changed` pin, and null if the user has no identity.
- On a refusal, `wrapTarget` calls `onIdentityRefused(channelID, userID)`.
- A handout (`rewrapForMissing`) skips a refused member. The manual re-share and the creator-only rotation use the same path.
- An atomic rotation names a refused member in `omitted`, and it does not wrap for that member. If a lookup fails or a member has no identity, the rotation returns `failed`, and nothing is committed.
- The client sends `omitted` only if the list is not empty.
- The server rule: `wraps` and `omitted` together are the roster, with no member missing, none twice, and no stranger. The caller cannot be in `omitted`. If the rule fails, the answer is `ErrRosterMismatch`.
- In the same transaction, the server deletes the rows of the new version for the omitted members. An older client can leave such a row, and it would block a later handout.
- `RosterObserver.noteRefusal` adds a key-changed notice for the refused member. It does nothing if no baseline is stored or if the notice is already waiting. It keeps the baseline, because the pin stays. `App.tsx` shows the notice at once, and not at the next roster change.
- When the user confirms the changed identity in the members panel, `App.tsx` observes the roster again and calls `reshareKey` for each channel of that member. The member then gets the key at the version of the channel. A device that does not hold the key does nothing.

### Voice (142-4)

Not started. The voice fingerprint check must read the identity through the pin store, as the wrap code does.
The slice must also give a rule for guests. That rule is not written yet.
The `todo` test in `native-call.test.ts` becomes a normal test when the slice lands.

## Limits

- Slice 142-2 protects the members that this device already pinned. At first sight, the device trusts what the server returns.
- An older server refuses a rotation that names omitted members, so the rotation fails there. A rotation with no omitted member works on an older server.
- If another account already took a device row, the row stays with that account. The real owner gets a new device id.
- No flow exists for a user who lost the encryption phrase.
- No flow replaces an identity. The server refuses every replacement.

## Check for a replaced identity

This query is read-only (PostgreSQL). It lists the signers of wraps that match no stored identity.
In a wrap of suite 2, the signer key is the 32 bytes after the first 92 bytes of the blob.

```sql
WITH signers AS (
  SELECT substring(wrap_blob FROM 93 FOR 32) AS k,
         min(created_at) AS first_seen,
         max(created_at) AS last_seen,
         count(*)        AS n
    FROM channel_keys
   WHERE wrap_suite = 2
   GROUP BY 1
)
SELECT encode(k, 'hex') AS signer, first_seen, last_seen, n
  FROM signers
 WHERE NOT EXISTS (SELECT 1 FROM identity_keys i WHERE i.ed25519_pub = k)
   AND NOT EXISTS (SELECT 1 FROM ephemeral_identity_keys e WHERE e.ed25519_pub = k);
```

Limits of the query:

- It finds only an account that signed a wrap before its identity was replaced.
- A deleted account also shows.
- The result on the development database was 0 rows of 341 signers.

## Slices

| Slice | Content | Status |
| --- | --- | --- |
| 142-1 | Tests first: the cross-account test, the identity overwrite test, the pin tests for the wrap paths, and the `todo` voice test. | built |
| 142-2 | The wrap policy: `wrapTarget`, the `omitted` list, the refusal notice, and the handout after a confirm. The server rule: `wraps` and `omitted` are the roster. | built |
| 142-3 | Identities are write-once over the socket. The error is `identity_exists`. | built |
| 142-4 | Voice reads the pin store. A rule for guests. | not started |
| 142-5 | A device id never changes its owner. `connUser` is the only caller lookup. The client makes a new id and reloads. | built |

Release plan: slices 142-1, 142-2, 142-3, and 142-5 go in one release. Slice 142-4 goes in the next release.

## Slice record

### Tests

- `test/integration/device_rebind_test.go` (`TestDeviceNeverChangesItsAccount`): a foreign device id gets 1008 "device unavailable", the upload path gets `ErrDeviceOwned`, and the owner can connect again. A second account with a new id keeps its own account on an open connection, also if the device row moves. `publish_identity` and `prefs_get` write and read only for the account of the session.
- `test/integration/identity_overwrite_test.go` (`TestSessionCannotReplaceIdentity`): the same keys again succeed, other keys get `identity_exists`, and generation 2 with an unchecked certificate gets `identity_exists`.
- `internal/store/rotation_test.go` (`TestRotateChannelKeyOmitsNamedMembers`): six bad `omitted` lists get `ErrRosterMismatch`, and a row that an older client left for an omitted member is deleted.
- `web/src/crypto/identity-pin.test.ts`: a handout and a rotation give no key to a replaced identity. A control test shows that a pinned member with an unchanged identity gets the key. A confirmed new identity gets the key after `reshareKey`. A failed lookup gives no key.
- `web/src/chat/roster-observe.test.ts`: `noteRefusal` adds one notice, keeps the baseline, and can add the notice again after a dismiss.
- `web/src/ws-client.test.ts`: `onDeviceRefused` fires once for 1008 with "device unavailable", and not for another reason or code.
- `web/src/voice/native-call.test.ts`: a control test for the pinned key, and the `todo` test for slice 142-4.
- `.claude/skills/run-chalk/identity-pins.mjs`: a Playwright test with two browsers. It starts its own chalkd and its own database, and it removes both at the end. It needs the `chalk-dev-pg` container and a built `bin/chalkd`, and it uses port 8446. See the checklist for what it covers.

### Verification

- Web: 2095 tests pass, and 1 is `todo` (slice 142-4). `tsc` and the build are clean.
- Go: `go build`, `go vet`, `gofmt`, and `go test` are clean. The store tests and the server tests pass on a real database.
- The integration suite ran on a fresh database with `-race`, in two runs. 106 tests pass, 0 fail, and 13 are skipped. No data race.
- Six old integration tests failed before this change. They connected without a session, sent plaintext to the default channel, expected an eviction that phase 09a removed, or used a hyphen in a username. The same change set fixes them (`test/integration/ws_test.go`, `innerchan_test.go`, and `store_test.go`). They now test the present behavior.
- Two integration tests are new: a connection without a session is refused, and plaintext and a non-member cannot send.
- Six deliberate breakages of a copy of the server were each caught.
- `identity-pins.mjs` on the present code: 48 of 48 checks, in six complete runs. It runs the key-changed warning, the identity wall, and the confirm button. The key goes to the member only after the confirm. It also runs the single reload with a new device id and two accounts in one browser. It also runs a voice join, connect, and leave. It also runs messages, edit, delete, reaction, upload, thread reply, remove, rotate, and add again.
- `identity-pins.mjs` on the code before phase 142 (server and client built from the last commit): the same test fails. A raw connection with the device id of another account was accepted. An upload that named it was accepted. The device row changed its owner. The stored messages of the first account then had the second account as author. A replaced identity got the rotated key, and no key-changed warning appeared.
- Two earlier runs did not complete. One stopped at the message menu after an image arrived. The message menu closes on any scroll (read in the code), so this is the probable cause. The test now opens the menu again and prints a `NOTE`. No `NOTE` appeared in four runs. The other run lost a thread reply because the test typed before the composer cleared its draft. This is a probable cause and was not caught. The test now waits for the focus.
- Not run: the same checks on a phone and in the iOS app, and the web voice engine with a replaced identity (slice 142-4).

## Manual checklist

Run `identity-pins.mjs` for two desktop browsers:

```
node .claude/skills/run-chalk/identity-pins.mjs
```

The test covers these actions:

- A sign-in of two users, and a friend request and accept
- Messages, edit, delete, reaction, upload, and thread reply
- Remove, rotate, and add again of a member
- A voice join, connect, and leave
- Two users in one browser
- A device id of another account, which makes one reload and then works
- The confirm in the members panel, which gives the key to the member that the rotation left out

The test does not set a channel avatar. Do that check by hand.

The checks that remain are a short look on a phone and in the iOS app:

1. Sign in, send a message, and join a voice call.
2. Sign out, and sign in as another user in the same app. The user must connect with no error.
3. In a channel with a member whose identity changed, the channel shows the key-changed warning. Confirm the member in the members panel.

## Open points

- 12 of the 13 skipped integration tests need running servers (`CHALK_TEST_HTTP_1` and `CHALK_TEST_HTTP_2`). The ones that were read connect without a session, so they would fail. The other skipped test needs `pg_dump`.
- The integration job of CI runs only by hand. It does not create the schema or the fixtures.
- `connUser` has 33 uses. Two of them are tested directly.
- Slice 142-4 is not started. Until it ships, the voice fingerprint check accepts a replaced identity.
- A flow to replace an identity does not exist. It must ask for the password and a TOTP code, and the peers must confirm the key.
- The server does not log a device move that happened before this fix, so the use of D1 is unknown.
