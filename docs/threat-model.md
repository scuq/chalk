# Threat Model

What chalk protects, what it does not, and — importantly — which of its
intended guarantees are **not yet met**. Every claim below is meant to be
checkable against the code; where a guarantee is aspirational it says so
rather than rounding up.

Last reviewed: 2026-08-09 (the trust-model revision).

## The trust model (revised 2026-08-09)

chalk's claims were re-scoped by scuq after the phase-83 fanout design's
review series established what defending against an actively malicious
server actually costs (the decision record in
[phases/PHASE-83-MSGSIG.md](phases/PHASE-83-MSGSIG.md); the retired
design at git `731eac5`). The claims are now exactly these:

1. **chalkd is honest.** The server software is trusted to run the
   protocol as written — store faithfully, deliver to the right
   members, assert membership and ordering truthfully. chalk makes
   **no** claim against a chalkd that actively lies.
2. **The host is not trusted for confidentiality of persistent
   storage — a server-side data breach must not reveal message
   contents** (narrowed 2026-08-09 twice, R18 then R19, to this final
   form). An attacker may read the database, filesystem data,
   backups, logs and snapshots, and such access yields **no** message
   plaintext, message keys, channel space keys, or *user* identity
   private keys — none ever exist server-side, with one exception for
   plaintext: the text of one message that a reporter chose to share in a
   report to the operator (phase 162). A report holds that text only if the
   reporter ticks an opt-in box, which is off by default. This is a
   disclosure by a recipient, who could always copy or screenshot the
   message, and not a read by the server. Details in "A server reading
   message content *by accident*" below. Three things are
   explicitly **equivalent to a malicious chalkd** and outside this
   claim: altering chalkd's executable code or live control flow;
   **altering the authorization state chalkd consumes** (membership
   is server-asserted, so a database write that inserts a principal
   makes honest clients wrap the channel key to it — **database
   manipulation is a real threat and chalk does not defend
   authorization state against it**, mitigated by phase 83's
   client-derived roster-diff notices, which surface a persisted
   change before any auto-reshare wraps to it, and by phase 99's
   credential hardening,
   [phases/PHASE-99-DBCREDS.md](phases/PHASE-99-DBCREDS.md)); and
   **live compromise of chalkd's process, memory included** — the
   server-identity private key lives there, its holder *is* the
   server to every pinned client, and clients auto-reshare to the
   roster the server presents (the R19 finding). The clean model:
   a DB dump, stolen disk or backup opens nothing (except text a reporter
   shared in a report); live chalkd
   compromise, authorization-table modification, or server-key theft
   is a lost trusted endpoint. Stored *cryptographic* objects —
   ciphertexts, wraps, identity records — remain tamper-evident and
   fail closed under phase 82's and 83's signatures; it is the
   authorization tables whose integrity is trusted.
3. **A client can detect a MITM toward its home server.** The network
   path is untrusted even with valid TLS; the client pins the server
   identity it registered with and proves it at every connection
   through an inner sealed channel (phase 83, built).

An operator (or intruder) who makes chalkd itself misbehave is
therefore outside the model — that is claim 1's boundary, stated here
once and referenced below rather than hedged in every section.

## What is actually built

- **Message and attachment bodies are encrypted in the browser** under
  per-channel space keys (AES-256-GCM), which are themselves wrapped to each
  member's X25519 identity key. The server stores ciphertext and opaque wraps.
  (`web/src/crypto/`, phases 22–25.)
- **Identity keys** are per-user X25519 + Ed25519, derived from a 24-word
  BIP-39 encryption phrase that never leaves the client.
- **Account auth is password + mandatory TOTP** (auth v2, phase 31). Passkeys
  are an additional convenience factor, never a bypass of the second factor.
  One exception exists (phase 139). On a review instance for app review,
  password login skips the TOTP step. The production binary has this code, and
  two gates guard it: the `CHALK_REVIEW_MODE` env var must be set, and the
  table `review_instance` must have its row. The migration leaves the table
  empty. No migration and no HTTP endpoint writes the row. The planned
  `chalkctl review init` (slice 139-2) is the only writer. If the env var is
  set and the row is missing, chalkd does not start. Account deletion on that
  instance also takes the password alone (phase 161). Step-up, the recovery
  reset, and signup enrollment still need TOTP. See
  [phases/PHASE-139-REVIEW.md](phases/PHASE-139-REVIEW.md).
- **Voice and video** ship (phase 30) and are E2E encrypted by WebRTC's DTLS,
  with the peer fingerprints signed by each side's Ed25519 identity key and
  verified before media flows (`web/src/voice/signal-crypto.ts`). Since 142-4 the
  check of a member uses the pin store (`web/src/voice/peer-key.ts`). A peer
  whose identity replaced the pinned one fails the check until the user
  confirms the new key in the members panel. The check asks for the key for
  each description, so a confirm works in a running call. A guest has no pins
  and trusts the first key of each person in the session. Unit tests cover both
  engines, and a browser test covers the web engine. The native engine in the
  iOS app was not run with a replaced identity.
  Since 149-2, the ring frames of a DM call (`call_ring`, `call_ring_cancel`,
  `call_decline`, and the two pushes) show chalkd who rings whom, in which DM,
  and when. `voice_join` already shows the same facts. The frames carry no
  content. chalkd keeps no ring state.
- **Transport** is TLS 1.3; the SPA is served with a restrictive CSP
  (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`).
- **Every message, edit and reaction is a signed sealed envelope**
  (phase 83): a canonical Ed25519-signed object inside the existing
  space-key encryption, verified fail-closed against pinned identities
  with typed verdicts (`verified` / `verified-former-identity` /
  `mismatch` / `forged` / `unpinned` / `unsigned`), a replay-triple
  dedup, append-only edit revisions whose chain is verified back to
  the original, and identity generations linked by signed
  `chalk-idgen.v1` certs so a database row alone can never mint a
  "retired identity" (`web/src/crypto/envelope.ts`, `idgen.ts`,
  `revisions.ts`).
- **Key rotation on membership shrink is first-responder and atomic**
  (83-5): the next sender uploads a signed wrap for every member and the
  version bump in one transaction. Since 142-2 a member whose identity
  differs from the pinned one gets no wrap. The sender names that member in
  `omitted`, and the server accepts the rotation only if `wraps` and `omitted`
  together are the exact roster; sends are gated (`rotation_required`)
  until it commits, so content is never sealed under a key a removed
  member still holds.
- **The home server's identity is pinned** at registration and proven
  at every connect through an inner sealed channel over the WebSocket
  (83-6, `internal/innerchan`, `web/src/crypto/innerchan.ts`); a
  changed key stops the client at a fingerprint-comparison wall.
  Only a read of the pin store that succeeds and finds nothing is a first
  contact. If the read fails, or the record is not a 32-byte key, the client
  ends the dial before the hello and dials again with backoff (142-6). At a
  first contact the client stores the key before the hello. If it cannot
  store the key, the dial ends too. A page that has read the key keeps it
  for its life. A browser whose storage is blocked for good cannot connect.
  The owner accepted this cost on 29 November 2026.
- **Roster changes are client-observed** (83-7, D.6): each device
  diffs the membership it sees against the set it last persisted and
  surfaces additions, removals and key changes as "observed" notices
  — recorded before any auto-reshare wraps to a newcomer.
- A message reminder is held only in the sealed prefs blob `reminders_enc`
  and in the local storage of the browser (phase 87,
  `web/src/chat/reminders-sync.ts`). The blob is AES-256-GCM ciphertext under
  an HKDF of the X25519 identity scalar. chalkd stores the blob and cannot
  open it. For a user with web push, the database also holds the due time of
  each pending reminder, as "Reminder wake records" describes.
- The place of the reader (phase 143, `web/src/chat/place.ts`) is held in
  `localStorage` under the key `chalk.place.v1`: the channel ID and the row seq,
  the user ID, the offset, and the time. It holds no message text. The page keeps
  it until the list opens, the user parks or signs out, or the record is
  ignored after 24 hours.

## Guarantees not met, or not met unconditionally

Intended properties the current implementation does not deliver outright.
Listed first, because a threat model that buries its gaps is worse than none.
One of them is now met *provided the operator has turned a setting on*, which
is written as such rather than rounded up to "fixed".

### Confidentiality against a malicious server — **conditionally met (phase 82)**

This was the phase-81 audit's C-01 and the gravest gap in the design. Phase 82
(`docs/phases/PHASE-82-SIGNEDWRAP.md`) closed it, but **the last step is the
operator's**, so the honest answer depends on one setting.

What phase 82 built:

- **Signed wraps** (suite 2). Every channel-key wrap chalk produces carries an
  Ed25519 signature over the sealed bytes *and* the slot — channel, key
  version, recipient, signer — under the canonical `chalk-wrap-sig.v1`
  encoding. Verify-then-decrypt, so a forged wrap never reaches the X25519
  private key.
- **An identity anchor.** A signature is only worth the answer to "which key is
  Bob's?", and before phase 82 that answer came from the server. Trust-on-
  first-use pinning (`web/src/crypto/trust.ts`) commits the server to its first
  answer about a peer, and the picture-word check (below) is now the *same*
  record at a higher assurance level rather than a parallel universe the crypto
  path could not read.
- **Downgrade resistance.** Once a device has opened one signed wrap for a
  channel, an unsigned one is refused for that channel at any key version; a
  filled key slot is never silently replaced; and the server refuses one member
  overwriting another's wrap slot except as a suite upgrade.
- **Guest links** carry the owner's public key in the URL fragment — the one
  value the server never sees — and the guest verifies against it.

**The condition.** Existing channels were full of unsigned wraps, so refusing
them outright would have locked users out of their own history. Instead a
self-healing sweep re-signs wraps as channels get used, and
`CHALK_WRAP_SIG_REQUIRED` is what finally withdraws acceptance of unsigned ones.
With the flag off, a server that reaches a channel before any current-build
member has opened it can still substitute a key.

Since 82-10 the flag defaults to **true**, so a new deployment meets this
guarantee out of the box — it has no legacy wraps to strand. The condition now
applies only to a deployment that predates phase 82:

> **For operators upgrading an existing deployment:** `chalkctl update` leaves
> your current setting alone, which for almost everyone is `false`. Run
> `chalkctl wrapsig status` until it reports READY — that means the sweep has
> re-signed every member's wraps — then `chalkctl wrapsig enable`. **Until you
> do, this guarantee is not met on your deployment.** `chalkctl wrapsig disable`
> puts it back if someone is stranded.

**Where this guarantee's edge now sits (revised 2026-08-09).** Channel
membership is asserted by the server and signed by nobody, and any key
holder auto-reshares the key to whoever appears in the roster. A server
that adds a principal it controls is therefore handed the key by a
legitimate member's client — signing a wrap proves who *sent* a key,
not who *deserved* one. Under the revised trust model this is an
**accepted property, not a gap**: claim 1 trusts chalkd not to do it,
and the client keeps it visible rather than silent (a join notice, and
a per-key provenance line in the members panel). What phase 82's
signatures + pins defend, and defend well under claim 2, is the *host*:
malware that tampers with stored wraps or substitutes key material in
the database is caught by verify-then-decrypt against pinned
identities. The former plan to authenticate membership itself (anchored
certificate chains) was retired with the malicious-server claim —
record in [phases/PHASE-83-MSGSIG.md](phases/PHASE-83-MSGSIG.md).

TOFU's own limit is also worth stating plainly: a server that lies from the
*very first* fetch of a peer gets its key pinned, and only the out-of-band
picture-word comparison ever detects that. What pinning closes is every *later*
substitution.

### Sender authenticity — **met (phase 83), with stated residuals**

Since phase 83 the body plaintext of every message, edit and reaction is
a canonical, Ed25519-signed envelope — sender, the signing identity
generation, the sender's own timestamp, parent/thread binding, body, and
attachment digests — signed then sealed under the existing space-key
encryption. Verification is fail-closed and typed: a server that
relabels the outer frame yields `mismatch` (the signed values win and
are what renders), a member forging another member's speech yields
`forged`, and content is displayed under an unmistakable warning rather
than dropped. The signing generation is sealed into every envelope and
resolved through the signed `chalk-idgen.v1` generation chain, so
history stays verifiable across key rotations and a fabricated
"retired identity" database row proves nothing.

Residuals, stated plainly:

- Server-minted message ID, timestamp and sequence stay *outside* the
  signature as receipt metadata: replay and re-dating are
  **detectable** (the replay triple renders once; the signed
  `sender_ts` is shown alongside receipt time), not prevented — and
  under claim 1 the server is trusted not to do them.
- Messages sent by builds predating phase 83 render uniformly as
  **`(unsigned)`** — one quiet label, no alarm, no false claim.
- Guest sends and pre-83 sealed reaction sets remain unsigned
  (recorded caveats in the phase doc).
- Signatures are transferable proof of authorship — the earlier fanout
  design's deniability was retired with its threat model.

## Adversaries chalk does defend against

### Network attackers (passive and active)

All traffic is TLS 1.3. Message-layer encryption sits inside it, so breaking
TLS does not by itself yield message bodies. An active attacker with a valid
certificate (CA mis-issuance, DNS takeover) occupies the server's *network*
position; phase 83's server-identity pin and inner sealed channel detect
someone other than the registered home server answering: the client pins the
server's Ed25519 identity at registration, every connection proves it over a
signed handshake, and every frame after it is sealed under per-direction
keys a TLS-terminating MITM does not hold. A changed key stops the client at
a fingerprint-comparison wall that only an explicit human choice clears. Two
honestly-stated limits: a MITM present at first registration wins that
device's pin, and a MITM that serves the SPA bundle itself is endpoint
compromise no in-page mechanism can detect (an installed PWA's cached bundle
narrows that window; it does not close it).

### A server reading message content *by accident*

Distinct from a *malicious* server: bodies are ciphertext in Postgres, so
backups, logs, an idle admin browsing tables, or a stolen database dump do
not expose message content. This is the guarantee that genuinely holds today,
and it is the one most compromises actually involve.

One exception exists, by choice of a user (phase 162). It is the exception
that claim 2 states. A member can report a message to the operator and can
share its decrypted text with the report, up to 4000 code points. The server
then stores that text in plaintext in the table `message_reports` (column
`excerpt`), as the reporter's client gave it. The server cannot check it
against the ciphertext, so a reporter can alter it. The operator can read it,
and so can anyone who reads the database, a backup, or a log of the database.
It stays after either account is deleted, and no retention limit exists yet.
The reporter decides for each report. A report without the text holds no
plaintext. See
[phases/PHASE-162-REPORT.md](phases/PHASE-162-REPORT.md).

The server still sees metadata in every case:

- who has accounts (usernames, public keys)
- who is in which channel
- when messages were sent — timestamps and ordering
- that a member reported a message, and the reason, since a report names the
  channel and the message (phase 162)
- message and attachment sizes
- coarse online/offline status
- that a message was edited and when — not its old or new text
- who reacted to which message and when — **not which emoji**: a reaction is
  one row per (message, reactor) holding that reactor's emoji set sealed
  under the channel key
- which devices of a user subscribed to web push, with the scope of each, and
  when each device last received a push (`last_used_at`), as long as the
  operator has turned push on
- for a user with one or more push subscriptions, how many reminders are
  pending and when each is due, if the operator turned push on.
  It does not see the message, the channel, the sender, or the text (see
  "Reminder wake records")

### Stolen credentials

Three separate secrets with three separate consequences:

- The **password** (+ TOTP) grants account access. Alone it does not decrypt
  history on a new device unless the seed wrap is present.
- The **recovery phrase** resets the password. It is a reset, not a login:
  it also requires a live TOTP code, or an explicit `reset_totp` that clears
  the second factor for re-enrollment.
- The **24-word encryption phrase** is the decryption root — it derives the
  identity key and unwraps space keys. Guard it like a wallet seed.

Since phase 81: changing the password revokes every other session, a recovery
reset revokes all of them, and both close the corresponding live WebSocket
connections. Rotating the recovery phrase, replacing TOTP, and adding or
removing a passkey each require the current password plus a live code, so a
stolen session cannot be escalated into permanent account takeover. Sessions
also expire 365 days after sign-in regardless of activity (90 days before
phase 158). A session that nobody uses for 30 days expires too.

This sentence did not hold for the identity key before phase 142. A session
alone could replace the identity of its account with `publish_identity`.
Since 142-3 the server stores an identity once and refuses every replacement
with `identity_exists`. No client has a flow that replaces an identity. The
flow must ask for the password and a TOTP code, and a later phase builds it.

### Identity-key substitution

Two defences, at two assurance levels, sharing one record since phase 82:

- **Trust-on-first-use pinning.** The first time this device resolves a peer's
  identity key it pins it. A later change is surfaced as "key changed" in the
  members panel, behind a wall that says what it means, and the crypto path
  refuses to adopt key material signed by a repudiated pin. This is automatic
  and needs no user action.
- **Sender-side pin check** (142-2). Before 142-2, a client wrapped a channel
  key to the identity that the server returned, and did not check the pin. A
  member whose identity replaced the pinned one then got the key. Now every
  wrap path (handout, re-share, and rotation) gives a key only to an identity
  with the pin `first_seen`, `pinned`, or `manually_verified`. A member with a
  `changed` pin gets no key, and the client shows a key-changed notice. The
  member gets the key after the user confirms the new identity in the members
  panel. This protects the members that the device already pinned. At first
  sight, the device trusts what the server returns.
- **Picture-word verification** (phase 24): an out-of-band comparison that both
  sides see the same fingerprint. Since 82-2 this upgrades the same pin rather
  than living in a parallel store the crypto path could not read.

Limits, stated plainly: TOFU cannot detect a server that lies from the very
first fetch of a peer — only the out-of-band check does that. Verification
remains optional and advisory for *conversation*: chalk will not stop you
talking to an unverified peer. It is no longer advisory for *key adoption*.

Both records survive the loss of a browser profile since phase 84: the pin set
is backed up through user prefs as AES-256-GCM ciphertext under a key derived
from the identity's X25519 scalar, so a new device restores its pins instead of
meeting every peer as a stranger — which is the one state in which a
substitution is adopted in silence. The server holds the blob and can neither
read a pin nor forge one; a tampered blob fails its tag and is discarded. What
it *can* do is withhold the blob or serve an older one, and neither gains it
anything: the merge only ever adds a record or strengthens the evidence behind
one, so a stale copy cannot delete a pin or downgrade it, and a withheld one
leaves the device where it would have been with no backup at all.

The merge deliberately refuses the obvious rule. If a device that pinned a
substituted key on first sight could overwrite a device holding the real one,
the backup would launder the attack into the machine that was about to catch
it. So a plain sighting never overturns another: same key merges, an
out-of-band comparison wins, and between two uncompared sightings the earlier
one stands. A peer who genuinely reinstalled therefore reads as "key changed"
until someone compares the new number out of band — an alarm rather than a
silent adoption, and one comparison settles it for every device at once.

### Device ids (phase 142)

A device id is not a secret. The client makes it, and other members get it in
voice rooms. Before 142-5, a `hello` with the device id of another account
moved that device row to the account of the session. Handlers found the caller
through the device row, so the session then acted as the other account on its
open connection. The author of a stored message also comes from the device row.
A test shows the first effect. The effect on the author is read in the code and
not run.

Since 142-5 a device id never changes its owner:

- A `hello` with a device id of another account closes the connection with
  code 1008 and the reason "device unavailable". The attachment upload answers
  HTTP 403 with `device_unavailable`.
- A handler takes the caller from the session of the connection (`connUser`),
  and not from the device row.
- The client then makes a new device id and reloads the page. If another
  account already took a device row, the row stays with that account.

It is unknown if anyone used the earlier behavior. The server did not log a
device move.

### Online guessing and resource exhaustion

Anonymous auth endpoints carry per-IP rate limits, with a much tighter budget
on the Argon2-heavy recovery paths and a concurrency bound on memory-hard
hashing (phase 81). TOTP has a per-account failure lockout. The in-flight
ceremony and pending-signup caches are size-capped.

Per-IP limits require `CHALK_TRUSTED_PROXY` to be set behind a reverse proxy;
`chalkctl` generates it. Without it every request appears to come from the
proxy and the limits collapse into one shared bucket.

## Adversaries chalk does NOT defend against

### Endpoint compromise

An attacker with live access to your unlocked device reads everything you
read. No E2E system defends against this.

### An actively malicious chalkd — by decision, not omission

The revised trust model (top of this document) trusts the server
software *and the authorization state it consumes*. A chalkd made to
lie — by its operator, by compulsion, by an intruder who reads or
controls the running process (the server-identity key lives in its
memory — claim 2's R19 boundary), **or by anyone who can write its
database's membership tables** (the R18 boundary) — can
misassert membership (and be handed channel keys by honest clients),
reorder and replay, withhold, and partition. The client keeps membership changes
visible (join notices, wrap provenance), which is not prevention and is
not claimed to be. What even a lying chalkd never gets: message
plaintext it was not legitimately sent, or the ability to substitute
stored key material undetected (phase 82's wraps + pins hold
regardless, because they bind to client-side identities it does not
control). The retired fanout design and its audit trail
(`docs/audits/`, git `731eac5`) document exactly what closing this
would take — quorum or witness machinery — if the claim is ever
revisited.

### Traffic analysis

Packet timings and sizes are visible. chalk does not pad messages, add cover
traffic, or hide that you use chalk.

### Denial of service

Rate limits blunt casual abuse. A well-resourced DDoS is the operator's
problem (Cloudflare or similar).

### Compelled access to the server

A subpoena yields metadata, ciphertext, wrapped keys, and credential hashes —
not plaintext message bodies. The one exception is report text that a
reporter chose to share (see claim 2). This is claim 2 doing its job, and it covers
the common compelled case (hand over the data) and the common intrusion case
(read the storage). An operator compelled to *act* — to make chalkd lie — is
the actively-malicious-chalkd case above, outside the revised trust model:
they cannot substitute a channel key (`CHALK_WRAP_SIG_REQUIRED`), but they can
add a principal and be handed the key by a member's client. Treat legal
compulsion as covered for *past* messages; *future* ones depend on the
operator staying honest, which is claim 1 stated in legal terms.

### Guest links

Whoever holds an unexpired ephemeral guest link **is** that guest; the link
is the credential. Links are shown once, live at most 24 hours, and can be
revoked. Guest rooms are off unless the operator enables them.

### Active MITM during initial registration

WebAuthn binds a passkey to the chalk origin, so a passkey registered on a
fake origin belongs to that origin. Mitigated by correct RP-ID locking to the
canonical origin.

## The desktop app's update channel (phase 105)

The desktop app (`desktop/`, phase 104) can replace itself: it downloads a
newer release, unpacks it beside the running version and restarts into it
(105-2). That makes the update channel the highest-privilege input the app
has — whoever controls it runs code on every desktop that updates — so it is
gated on a signature, not on where the bytes came from:

- The release workflow signs `SHA256SUMS.desktop` with an **Ed25519 release
  key** (`tools/make-release-key.sh`; private half a GitHub Actions secret,
  public half pinned in `desktop/src/selfupdate/key.ts`). The app verifies
  that signature with WebCrypto, then the archive's SHA-256 against the
  signed sums, then unpacks; the running version is never modified.
- Anything short of a full verification degrades to "a newer release
  exists, here is the link" — never to a retry with weaker checks, never to
  a silent install. No pinned key (a fork, or this repo before the key is
  made) means the app never installs anything.
- The native macOS app (phase 138) checks the same signed table with the same
  key. When it ships in slice 138-11a, it also checks before the swap that the
  new bundle has a valid code signature from the same team as the running app.
- The native Windows app (phase 151, slices 151-8 and 151-9) has the update
  core and the update interface built. The core checks the same signed table with the same pinned key, and a test holds the
  two copies of the key together. After the unpack it checks that the new
  `chalk.exe` reports the version of the release as its file version. If the
  running `chalk.exe` has an intact Authenticode signature, it also requires
  that the new one has an intact signature from the same certificate
  (compared by SHA-256 thumbprint). It accepts an untrusted root as intact,
  because the release certificate is self-signed. If the running app is
  unsigned, only the signed sums gate the update. The owner set
  `WIN_SIGN_PFX_B64` and `WIN_SIGN_PFX_PASSWORD` on 8 December 2026. The
  job `native-windows` signed both exes of v0.15.0, and this started the
  signer check for every later update. A new signing
  certificate means that users install that release by hand once. The overrides
  `CHALK_UPDATE_API`, `CHALK_UPDATE_BASE`, and `CHALK_UPDATE_KEY` exist in
  Debug builds only. A Release build does not contain them, so they cannot
  change the key or the source of an update.
- The switch from the Electron app to the native app on macOS starts with an
  empty local state. The server pin and the pinned contact identities are
  pinned again at first contact. The owner accepted this on 30 November 2026.
- **What this trusts:** scuq's release key. Compromise of that key, of the
  CI secret holding it, or of the machine that generated it is compromise
  of every desktop that updates. GitHub itself is *not* trusted: release
  write access alone cannot produce a signature. Same posture as
  `CHALK_WRAP_SIG_REQUIRED` — the trust anchor is a key scuq holds, and the
  check fails closed.
- **What it does not defend against:** a malicious release signed with the
  real key (that is the key holder), and downgrade to an older *signed*
  release is prevented only by the version comparison (`isNewer`), not by a
  signed timestamp — a future rotation note in the phase doc.

## The iOS shell (phase 136)

The iOS shell (`ios/`, phase 136) is a small app with one web view.
It loads the home server and bundles no part of chalk.
The user must trust it, in the same way as the desktop app.

- The developer signs the shell, and Apple delivers it.
  The shell can read the whole content of the page.
- The home server still serves the client.
  A MITM that serves the SPA bundle itself is endpoint compromise.
  The shell does not change this.
- The shell grants camera and microphone only to the server origin.
  The shell answers the push bridge (`chalkPush`) only for the main frame of that origin.
  The origin must be https and must have the same host and port as the server URL.
  The shell denies all other requests.
- The server pin, the session cookie, and all crypto stay in the page.
  They stay keyed to the server origin.

The shell adds a call bridge in phase 140 (slice 140-3a).
It exists in all builds since slice 140-9d.
The handler `chalkCalls` is a third message handler, after `chalkPush` and `chalkShell`.
It answers only the main frame of the server origin and refuses all other frames.
The native engine runs the media of a voice call in the app process:

- These cross from the page to Swift: the local and remote SDP, the ICE candidates, and the peer keys (user ID and device ID).
  The ICE server list also crosses, with the TURN username and credential.
  The SDP carries the DTLS fingerprints and the ICE candidates, so it also carries IP addresses.
  The mute, deafen, and speaker state also cross.
  Since slice 140-3b, the volume and the mute flag of each person cross.
  A sound request also crosses, with a sound URL and a volume.
  Since slice 140-4, the settings of the transmit gate also cross: the mode, the two levels, and the hold time.
  The state of the push-to-talk key crosses too, and so does the request for microphone levels.
  Since slice 140-7, the blur setting also crosses: a flag for the background blur of the own camera.
  Since slice 140-9b, the request `park` also crosses. It carries no data.
  Since slice 140-9c, the request `stats` also crosses. It carries no data.
- These cross from Swift to the page: the local ICE candidates, the connection and signaling states, and the audio level of each peer.
  Interruptions and the audio route also cross.
  Since slice 140-4, the state of the transmit gate and the level of the own microphone also cross.
  Since slice 140-9b, the reply to `hello` carries the flags `park` and `parked`.
  The flag `parked` shows that the app holds silent audio of a call for a short time.
  Since slice 140-9c, the reply to `stats` also crosses.
  It holds entries of seven types of the statistics of each connection, and the cost of the blur.
  The entries hold the network addresses of the peers, but no credential.
  The page checks the entries again before it uses them.
- Slice 140-5b adds received video. The app decodes and draws each received video in the app process.
  The bridge also carries the stream IDs of the received videos, and for each video, if pictures arrive.
  The page also sends the stream IDs of the screen shares, with the volume and the mute flag of their audio.
  No picture crosses to the page.
- Slice 140-5c adds the own camera. The app captures and encodes the camera in the app process.
  The page sends the request to open, turn, or close the camera, and the highest bit rates for the microphone and the camera.
  The app sends only the state of the camera to the page: if it runs or if the system took it away.
  No picture crosses to the page.
- The app plays a sound only if its URL is https and has the server origin. The bridge refuses any other sound request.
  The download of a sound refuses redirects, so a redirect cannot lead to another origin.
- Slice 140-5a adds a fourth handler, `chalkCallView`, for the native call screen.
  It exists in all builds since slice 140-9d.
  It answers only the main frame of the server origin.
  These cross from the page to Swift: the room title, the display names, and the face pictures.
  The mute state, the speaking state, the error text, and the theme colors also cross.
  The user actions cross from Swift to the page.
  No key and no message text cross.
- The page keeps the WebSocket, the `voice_*` frames, the space key, and the Ed25519 identity key.
  The page also seals every signal, and it signs and checks the fingerprints.
  Swift never gets the space key or the identity key.
- The page checks the signature of a remote SDP before it sends the SDP to Swift (`Negotiator.onOffer` and `Negotiator.onAnswer`: verify, then `setRemote`).
  The native engine applies no SDP that failed the check.
- The DTLS keys and the call media are now in the app process (the WebRTC framework).
  Before, they were in the WebKit process.
  The media protection does not change: DTLS-SRTP, with fingerprints signed by the identity keys.
- The shell can already read the whole page (see above).
  The call bridge does not change this.

The shell has no web push, so phase 136 adds a native push sender in chalkd.
The sender uses the Apple Push Notification service (APNs), and it adds a second third party after web push.
See "Third parties: APNs (phase 136)".
chalkd can send to Apple since 136-4b.
Since 136-4d part 2, the page in the server origin can ask the app for a push registration.
The registration is the device token and a public key.
The private key stays in the Keychain of the device.
The token and the public key travel only on the sealed WebSocket, as before.
Since 136-4d part 3, a notification extension in the app decrypts each push on the device.
The extension reads the key pair from a Keychain item that is shared with the app through an access group.
The item is readable after the first unlock and never leaves the device (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`).
If the extension cannot decrypt, or if its time runs out, the notification shows the constant fallback text "chalk" and "New notification".
Passkeys possibly do not work in the web view, because associated domains are compiled into the app.
Password with TOTP is not affected.
This is unmeasured.

## Third parties: web push (phase 65)

Web push is the first feature in which chalkd contacts a service that the
operator does not run. The service is the push service of the browser
vendor, for example Apple, Google, or Mozilla. chalkd contacts it only if
two conditions hold:

- The operator turned push on with `chalkctl push enable`.
- A user turned push on for one device, and that browser gave chalkd a
  subscription.

Without both, chalkd sends nothing to any third party. Guests cannot
subscribe. The browser sends its subscription to chalkd only over the
sealed WebSocket (phase 83). A network attacker therefore cannot swap the
endpoint or the VAPID key (the key that identifies the sender to the push
service).

### What the push service learns

For each push, the push service sees:

- The endpoint. The push service minted it, so it knows the device.
- The time of the push. This tells it that someone behind that device is
  being messaged now. It is the largest leak, and chalk does not defend
  against it (see "Traffic analysis").
- The source address of chalkd.
- The VAPID public key and the VAPID subject. Both are stable. They link
  all devices of one deployment to one operator contact.

The push service does not learn the content, the sender, or the channel.

- The payload is encrypted to the browser (RFC 8291). The sender handle,
  the channel name, and the ids are inside it.
- The payload is padded to one fixed plaintext length. Every body has the
  same size, so the size does not identify a sender or a channel.
- The `Topic`, `TTL`, and `Urgency` headers have the same value on every
  message push. A reminder push has other values (see "Reminder wake
  records").

chalkd sends at most one message push per user and channel in 60 seconds. The
count is in process memory, so a restart of chalkd resets it. Each chalkd
process counts alone. A reminder push has no such limit.

### What chalkd sends to the browser

The payload holds no message content. The server has only ciphertext, and
the payload type has no field for a message body. A test checks this. The
payload does hold metadata that the server already has: the sender handle
(for a guest, the display name), the channel name (not for a direct
message), ids, and a badge count. The badge count is the number of direct
message channels with unread messages plus the pending friend requests, at
most 99.

chalkd sends a push to a channel member only if all of these are true:

- The member is not the sender.
- The member has no device in state `online`. A user whose devices are all
  `away` gets pushes.
- The member has a subscription made with the current VAPID key.
- The scope of the subscription fits the channel. Direct messages go to
  every scope. Other channels go only to scope `all`.

Muted channels still push under scope `all`. The server cannot read the
sealed notification rules, so this is an accepted property.

### Reminder wake records (phase 87)

A reminder is private to the user. It holds the channel, the message ID, the
message time, the sequence number, the preview text, and all times. It lives
only in the sealed prefs blob `reminders_enc` and in the local storage of the
browser. The blob is AES-256-GCM ciphertext under an HKDF of the X25519
identity scalar. chalkd stores the blob and cannot open it.

To send a push when chalk is closed, chalkd also holds wake records. The
table `reminder_wakes` holds a row only if both of these are true:

- The operator turned push on.
- The user has one or more push subscriptions.

For such a user, the table holds one row for each pending reminder whose due
time has not passed. A row has three values:

- The user ID.
- The reminder ID. It is a random UUID that the client makes. It names no
  message and no channel.
- The due time.

The server, and anyone who reads the database, therefore learns for these
users how many reminders are pending and when each is due. They do not learn
the message, the channel, the sender, or the text. The due times are
metadata in the database.

A user with no push subscription on any device leaves no row. A database
trigger deletes the rows of a user when the last subscription of that user
goes, by any path. The client sets the rows with the frame
`reminder_wakes_set`. The frame travels only on the sealed channel.

At the due time, the server deletes the row. If a device of the user is in
state `online`, the server sends nothing, because the open client fires the
reminder. If no device of the user is online, the server sends one push to
each subscription made with the current VAPID key. The push has these
properties:

- The plaintext is `{"v":1,"kind":"reminder","reminder_id":"<uuid>"}`.
  The payload is encrypted to the browser.
- The TTL is 24 hours.
- The `Urgency` is high.
- There is no `Topic` header.

The notification has only the text "Reminder: a message is due". The service worker
has no key, so the text cannot hold more. The push service sees one more push at
that time, with high urgency. A push at exactly 09:00 or 18:00 local time
(the preset times) can look like a reminder to it.

A stolen database therefore yields no sent message through this feature, so
claim 2 holds. The due times are metadata in the database.

An actively malicious chalkd is outside the model (see "An actively malicious
chalkd"). It can send a reminder push at any time with any reminder ID, or
withhold one. The page acts on a click only if its own sealed set holds that
ID. It then jumps to the message that the set names.

### Theft of the VAPID private key

The VAPID private key is in the environment file of chalkd. Mallory can
steal a copy of that file together with a copy of the subscription table.
Mallory can then send notifications to the subscribed devices that look
like they come from this server. Mallory cannot read a message, because the
key and the table contain no message content. Claim 2 holds. The attack
continues until the operator runs `chalkctl push rotate-key --yes`. After
the rotation, the stored subscriptions no longer match the key, and chalkd
does not use them. Each device must subscribe again.

## Third parties: APNs (phase 136)

The iOS shell has no web push, so chalkd sends a push to the app through the Apple Push Notification service (APNs).
Apple is a second third party for push, after the push services of web push (see "Third parties: web push (phase 65)").
chalkd contacts Apple only if all of these are true:

- The operator turned push on with `CHALK_PUSH_ENABLED` and set the `CHALK_APNS_*` values.
- A user turned push on for one device of the app.
- That app gave chalkd a registration.

Without all three, chalkd sends nothing to Apple.
Guests cannot register.
The app sends its registration to chalkd only over the sealed WebSocket (phase 83).
A network attacker therefore cannot swap the device token or the key of the app.

Slice 136-4b built the server side.
Slice 136-4d part 2 built the registration from the app.
Slice 136-4d part 3 built the extension that decrypts on the device.

### What Apple learns from each push

For each push, Apple sees:

- The device token. Apple minted it, so it knows the device.
- The bundle id of the app, in the `apns-topic` header.
- The source address of chalkd.
- The time of each push. Apple can tell how often a device gets pushes and when.
  This is the largest leak, as for web push, and chalk does not defend against it (see "Traffic analysis").
- The provider token. It names the team id and the key id of the Apple developer team.

Apple does not learn the content, the sender, or the channel.

- The body always holds the same constant alert text, and one ciphertext.
- The ciphertext is RFC 8291 output of the same code as web push.
  chalkd encrypts it to a key pair that the app made.
  Apple has no key.
- The ciphertext has one fixed length, so every body has the same size.
- The headers are constant: push type alert, priority 10, expiration at now plus 24 hours, and no collapse id.
  No header names a channel or a sender.

The plaintext of a push is the same as for web push, and it is the same bytes for every device of a user.
It holds the sender handle, the channel name, ids, and a badge count, and it holds no message content.
The cooldown is also the same.
A user gets at most one message push per channel in 60 seconds, across all devices, web and native.

### What Apple learns from the registration

The app registers with Apple on the device (136-4d).
Apple learns that this device has the app installed, and it gives the app the device token.
The token reaches chalkd only over the sealed WebSocket.

### What chalkd stores

A registration is one row of the table that web push uses.
The row holds these values:

- The device token.
- The public key and the authentication secret that the app made.
- The scope.
- The subscription key (the bundle id and the environment).
- Timestamps.

It holds no message data.
The row belongs to the login session and ends with it.
A stolen database therefore yields no sent message through this feature, so claim 2 holds.

### Theft of the APNs key

The APNs key (the `.p8` file of Apple) is in the environment file of chalkd.
Mallory can steal a copy of that file.
Mallory can then send notifications to the devices of the app whose tokens Mallory knows.
Mallory cannot read a past push, because every push is ciphertext.
Mallory cannot make a ciphertext that the app accepts, because that needs the key of the device.

One residual risk exists.
If the notification extension of the app does not run or times out, iOS displays the alert text of the push as sent.
A forged push with a chosen alert text would then display that text.
The server always sends the constant fallback text.
The extension of 136-4d replaces the text with the decrypted text, or with a constant fallback text if it fails.
It cannot replace the text if iOS does not run it.

The key belongs to the Apple developer team, not to one chalk server.
Only a server that holds the key of the team can push to the app.
A user who enters another chalk server on the server screen gets no native push from it.

## Out of scope

- Federation (server-to-server, à la Matrix) — considered and declined,
  and under the revised trust model effectively closed: claim 1 trusts
  *your own* chalkd, and membership is server-asserted by design, so
  federating would extend that full trust to servers the operator does
  not run. Reasoning, and what *does* work across deployments, in
  [phases/PHASE-88-FEDERATION.md](phases/PHASE-88-FEDERATION.md).
- Anonymity (no Tor integration, no IP hiding)
- Anti-spam beyond rate limits
- Forward secrecy and post-quantum security — explicit non-goals of the
  phase 22+ design

## Cryptographic primitives

All client-side crypto is native WebCrypto; nothing is bundled or hand-rolled.

| Purpose | Primitive |
|---|---|
| Password → master key | Argon2id, server floor 256 MiB / 3 passes / 1 lane |
| Auth proof & KEK | HKDF-SHA256 over the master key |
| Recovery-phrase hashing | Argon2id, 64 MiB / 1 pass / 2 lanes (the phrase carries 256 bits, so the cost is anti-theft, not anti-guessing) |
| Identity keys | X25519 (agreement) + Ed25519 (signatures) |
| Key wrapping | Ephemeral X25519 + HKDF-SHA256 + AES-256-GCM |
| Message & attachment bodies | AES-256-GCM, random 96-bit nonces |
| TOTP secrets at rest | AES-256-GCM under `CHALK_TOTP_ENC_KEY` |
| Transport | TLS 1.3 |
| Voice/video media | DTLS-SRTP, fingerprints signed with Ed25519 |
