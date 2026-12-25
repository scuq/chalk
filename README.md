<p align="center">
  <img src="web/icons/logo.svg" width="140" alt="chalk logo">
</p>

<h1 align="center">chalk</h1>

A self-hosted, end-to-end-encrypted group chat: one Go binary, Postgres, and a
browser client. Near-black with soft mint text by default (fifteen themes, four
bundled monospace fonts),
Slack-style threading, Discord-style voice/video rooms.

Accounts are password + TOTP; passkeys are an optional convenience on top,
never a bypass of the second factor.

> **Crypto status.** chalk is **end-to-end encrypted**. Messages, edits,
> reactions and attachments are encrypted in the browser under per-channel
> space keys (AES-256-GCM), and the server stores only ciphertext. Every
> message, edit and reaction is also an Ed25519-signed envelope that the client
> checks against pinned identities. The client pins the identity of the server
> it registered with, and it stops at a changed server key. Three limits
> remain:
>
> - chalkd is trusted. Channel membership is server-asserted by design, so a
>   chalkd that lies about the members can be handed a channel key by a
>   member's client.
> - With `CHALK_WRAP_SIG_REQUIRED` off, a server can substitute a channel key
>   on a channel before any current-build member opens it. It is on by default
>   for a new deployment. An older deployment must run `chalkctl wrapsig
>   enable`.
> - Guest messages are unsigned, and the app has no screen to rotate your
>   encryption phrase.
>
> See [docs/threat-model.md](docs/threat-model.md) for what holds today, what
> does not, and the metadata the server sees regardless.

## What's in it

Everything here is built and released. Features that are off by default say so.

- **Messaging**: channels, direct messages, threads with titles and a thread
  inbox, replies, quoting a message, @mentions with autocomplete, typing
  indicators, per-user unread tracking with a new-messages divider that syncs
  across your devices, day marks while you scroll back, and search of the
  messages on your device (Ctrl/Cmd+K) that can walk the full history.
- **Message actions and formatting**: react with emoji and see who reacted,
  edit your own messages within 15 minutes (marked `(edited)`), and delete under
  per-channel rules (your own words are always yours to retract). Also an emoji
  picker, typed emoticons that become emoji, code blocks, compact link labels,
  and link previews for YouTube and Steam that you opt in to. Nano markdown
  (italics, bold, code) is off until you turn it on.
- **Reminders**: set a reminder on any message from its menu, with presets for
  this evening, tomorrow morning, tomorrow evening, this weekend and next Monday,
  or a date and time you pick. A clock mark shows on the message while the
  reminder waits. A reminders list has show message, snooze and done. At the due
  time the reminders button gets an accent line, the tab count includes it, and chalk
  plays the notification sound and shows a desktop notification that jumps to
  the message. With web push on, a reminder also reaches a closed chalk, and
  that notification shows no message text. Reminders sync across your devices,
  and the server cannot read them.
- **Attachments and media**: encrypted uploads with encrypted previews, drag and
  drop, clipboard paste, per-file progress, a tile grid for several pictures, a
  gallery that pages and zooms, and video that shows a poster frame and plays in
  the chat. Giphy is a per-user opt-in. A channel owner can pin a banner image.
  Profile pictures with a crop step are off until you turn them on.
- **Voice and video**: voice channels over a WebRTC mesh with coturn as the
  mandatory relay, camera and screen or game sharing together, adaptive quality,
  background blur, device pickers, microphone modes and push-to-talk keys,
  per-person volume that can go past 100%, call sounds, pop-out windows, and a
  scratchpad. Temporary rooms with guest links are also available. Voice is off
  by default (`CHALK_VOICE_ENABLED`). Guest rooms are off unless the operator
  enables them.
- **Notifications**: notification sounds in selectable themes, per-channel
  notification priority and rules that follow you across devices (encrypted),
  desktop banners, a blinking tab, and an unread count in the tab title. Web
  push is per device. It is off until the administrator runs `chalkctl push
  enable`. A push never shows the message. A message push names the sender and
  the channel, and a reminder push names neither.
- **Privacy and encryption**: end-to-end encryption with signed envelopes,
  pinned identities and key-changed warnings, picture-word verification, a
  pinned server identity with its fingerprint in settings, notices for roster
  changes that your device observes, a channel key that rotates after a member
  leaves, signed voice fingerprints, a backup of your pins, and a parking lot
  (F9) that hides chalk from a passer-by. The caveats are in the crypto status
  box above.
- **Governance and channel types**: text channels, voice channels, and
  temporary voice rooms. Each channel is `dictator` or `democratic`. In
  democratic mode, membership changes, deletions and mode changes run as
  proposals that the members vote on. A democratic channel cannot be renamed.
  The owner of a channel can rename it and give it a short name.
- **Accounts and identity**: password and mandatory TOTP, optional passkeys, two
  separate 24-word phrases (one resets your login, one is your encryption
  identity), multi-device onboarding with the encryption phrase, a security
  panel (change password, reset TOTP, passkeys), sessions that end 30 days after
  the last use or one year after sign-in, and an in-app admin panel for block, unblock, soft-delete, purge, and
  an email blacklist.
- **Roster and organisation**: a friends list with a directory and one-click
  add, hover cards, online and away status, channel groups and a roster filter,
  an order by creation, by activity or by hand (drag and drop on a desktop),
  hidden channels, and chaos mode (one list of text channels, newest first),
  which is on by default on a desktop.
- **Phone layout**: the conversation list is the phone layout, with friend
  chips, a filter bar, icon buttons for the parking lot, threads, filter, add a
  friend, new channel and reminders (only while you have one), a full-width message box, grouped messages, a slide
  between the list and a chat, and a swipe back. In a call, the phone has a call
  bar, a call view with a camera flip button, and a screen wake lock. A long
  press on a row opens a sheet. Some checks on a real phone are still open (see
  [docs/open-items.md](docs/open-items.md)).
- **Desktop app**: an Electron app for Linux and a native app for Windows and
  macOS, with a tray or menu bar item, close to tray, a system default browser
  for links, OS-level away detection, and signed self-update. See [Desktop app](#desktop-app).
- **Look and feel**: fifteen themes (five light, ten dark), four bundled
  monospace fonts with sans and serif, text-size steps, a full-window width,
  a resizable sidebar and message box, hidden scrollbars as an option, per-user
  nick colours, an installable PWA, a version badge, and a what's-new note after
  an update. Flair (animated frames, flame and wave) is off by default. A
  seasonal scene in the top bar has a switch per device and a server switch.
- **Operations**: `chalkctl` deploys, updates, backs up, restores and migrates a
  whole host from cosign-verified container images, with a weekly update timer
  and Caddy for TLS. It also gives a maintenance page, `chalkctl metrics` for
  Postgres, `chalkctl push`, `chalkctl review`, `chalkctl wrapsig`, `chalkctl ephemeral`, and
  `chalkctl serverkey show`. The server can log sign-in events, slow requests,
  a connected-user snapshot, and a web access log.

## Screenshots

The default dark theme (fourteen more in settings) and the light theme, on a
dev instance. The two shots show the same conversation.

### Desktop

![A channel in the dark default theme. The sidebar lists a friend, the Parking Lot, threads and two channels. The conversation shows reactions, an @mention and a thread indicator with two replies](docs/screenshots/chat-desktop.png)

![The same channel in the light theme: a cream page with dark green text, and the same sidebar, messages and reactions](docs/screenshots/chat-desktop-light.png)

![The dark theme with the thread panel open on the right, showing the first message of the thread, two replies and the reply box](docs/screenshots/chat-thread.png)

### Voice and video

A voice room with two cameras on, in the dark and the light theme. The video is
a test pattern from Chromium's built-in fake camera, because the browser that
took the shots has no real camera.

![A voice room in the dark theme. Two camera tiles show a test pattern (a green screen with a counter and a pie shape) above the room scratchpad. A column at the left holds the call timer and the mute, deafen, camera, share, settings and leave buttons](docs/screenshots/voice-desktop.png)

![The same voice room in the light theme, with the same two test-pattern camera tiles](docs/screenshots/voice-desktop-light.png)

### Phone

The conversation list, a conversation, and the call view.

<p>
<img src="docs/screenshots/chat-mobile-list.png" width="250" alt="The phone conversation list: five icon buttons, two friend chips, an unread channel, an unread direct conversation, and a read channel">
<img src="docs/screenshots/chat-mobile.png" width="250" alt="A phone conversation. A channel shows a reaction. The message box has a full-width field above a row of tools and the send button">
<img src="docs/screenshots/voice-mobile.png" width="250" alt="The phone call view. The other person fills the screen as a test pattern, and your own camera is a small tile in the corner. The controls are muted, deafen, camera, share and leave">
</p>

## Quick start (development)

Requirements: Go 1.27+, Node 22+, Docker 24+, Bash 5.2+, `make`, `git`.

```sh
git clone https://github.com/scuq/chalk
cd chalk
make dev          # Postgres + chalkd + SPA, foreground on :8443
```

Then open <http://127.0.0.1:8443/> and sign up: pick a handle, set a password
(at least 20 characters across 4 character classes), scan the TOTP QR code, and
write down both 24-word phrases. To test a two-user flow, register a second
account in another browser profile (or a private window) and add them as a
friend from the first.

Stop with Ctrl-C; `make dev-down` removes the Postgres container.

To take the reserved admin account, set `CHALK_ADMIN_USERNAME`,
`CHALK_ADMIN_EMAIL` and `CHALK_ADMIN_BOOTSTRAP_TOKEN` before starting, then
open `/?admin_token=<token>` and complete signup. The claim is one-shot: once
the admin account has credentials, the URL does nothing.

## Deploying it

`chalkctl` is the deployment manager — one binary that installs and runs a
whole chalk host:

```sh
chalkctl init      # verify + pin the image, render config, bring everything up
chalkctl status    # deployed version, digest, service states
chalkctl update    # verify, swap, health-check, roll back on failure
chalkctl up        # start the stack; `down` stops it
chalkctl backup    # encrypted archive of the database + env + config
chalkctl restore   # load such an archive into an initialized host
chalkctl maint     # on|off|status — serve a notice instead of the app
chalkctl metrics   # what postgres knows about its own performance
chalkctl review    # init|up|down|registration|status|remove — a demo instance for app review
chalkctl images    # version/revision/created for each image in the stack
chalkctl reconfigure-turn   # re-render + restart coturn only
```

It renders podman Quadlet units for chalkd, Postgres and coturn, sets up Caddy
for TLS, verifies GHCR pulls with cosign, and installs a weekly update timer.
See [docs/deployment.md](docs/deployment.md).

### Backups

```sh
chalkctl backup --out /root/chalk.chalkbak
```

One password-encrypted file (Argon2id + AES-256-GCM) holding the database —
every message, channel, membership, device and attachment, since attachment
ciphertext is a database column rather than a file — plus `chalk.env` and
`chalkctl.conf`. The env file matters as much as the dump: `CHALK_TOTP_ENC_KEY`
is what the stored TOTP secrets are encrypted under, and a database restored
without it locks every account out at the second factor.

The password comes from `--password-file`, `$CHALK_BACKUP_PASSWORD` or a
prompt, and there is no recovery path if it is lost. Nobody is interrupted
while a backup runs: `pg_dump` reads a consistent snapshot. Every Postgres
command runs inside the container, so the host needs no `psql`.

### Moving to a new host

```sh
# old host
chalkctl maint on --message "moving to a new server, back by 14:00 UTC"
chalkctl backup --out /root/chalk.chalkbak
scp /root/chalk.chalkbak newhost:/root/

# new host — a normal fresh init first, so Caddy issues real certificates
# and the stack is proven healthy before any data is at stake
chalkctl init --domain chat.example.org --rootful \
    --admin-username <name> --admin-email <addr>
chalkctl restore /root/chalk.chalkbak
chalkctl maint off
```

`restore` requires an initialized host and never touches the units, the
Caddyfile or the image pin. It replaces exactly two things: the contents of the
database, and `CHALK_TOTP_ENC_KEY` in the env file. Everything else `init`
generated stays, because it belongs to the host actually serving — its Postgres
password, its TURN secret, its WebAuthn RP ID.

It streams the archive in one pass, showing the source domain, version and
backup date and asking you to confirm before anything is written, and the load
runs as a single transaction: a restore either lands completely or leaves the
database as it was.

**Keep the domain the same** if you can. Passkeys are bound to it, so a rename
invalidates them — everyone can still sign in with password + TOTP and enrol a
new passkey. Sessions, identities and message history survive either way. If
the domain does change, point DNS at the new host before `init`, or Caddy
cannot issue a certificate.

### Metrics

```sh
chalkctl metrics              # sizes, cache hit ratio, growth, bloat, bad plans
chalkctl metrics --sample 30s # two readings, reported as rates
```

Reads only Postgres' in-memory statistics views, so it costs no table I/O and
is safe on a busy host — no `count(*)`, no `pgstattuple`, no summing attachment
bytes. Row counts are planner estimates and attachment volume comes from
partition sizes, which is also why growth-per-month is free: `messages` and
`attachments` are partitioned monthly, so the partition sizes *are* the curve.

It surfaces the things that explain a slow server: cache hit ratio, anything
sitting idle-in-transaction (which blocks autovacuum database-wide), tables
being read start-to-finish, dead rows autovacuum has not reclaimed, indexes
never read, and checkpoints forced by WAL volume. Per-query timings are opt-in
via `chalkctl init --force --pg-stat-statements`, since collecting them costs a
little on every statement.

### Maintenance mode

```sh
chalkctl maint on --message "back by 14:00 UTC"
chalkctl maint off
```

Re-renders only the Caddyfile so Caddy answers every request itself with a 503
notice, then reloads it in place. Caddy stays up, so the certificate keeps
renewing while the app is down — without this, stopping chalkd leaves everyone
on a bare 502. `/healthz` still reaches chalkd, so `update` and `restore` can
tell a healthy app from a hidden one, and `init --force` preserves the mode
rather than putting the site back in front of users mid-repair.

## Desktop app

chalk also ships as a desktop app for **Windows, macOS and Linux** (phase
104, record in [docs/phases/PHASE-104-DESKTOP.md](docs/phases/PHASE-104-DESKTOP.md)).
On Linux it is an Electron shell. On macOS it is a native app
(phase 138, record in [docs/phases/PHASE-138-MACOS.md](docs/phases/PHASE-138-MACOS.md)),
a SwiftUI shell with a `WKWebView`, like the iOS app. On Windows it is a native app
(phase 151, record in [docs/phases/PHASE-151-WINDOWS.md](docs/phases/PHASE-151-WINDOWS.md)),
a C# WinForms shell with WebView2. Each one is a shell around
your server's own page — nothing of chalk is bundled into it, so it is always
exactly as current as the server it opens — plus the things a browser tab
cannot do:

- **links open in your system default browser**, whatever the app is built on;
- **close to tray**: closing the window keeps chalk connected, notifications
  keep arriving, the tray icon (on macOS, the menu bar item) brings it back;
  *Quit* is in the tray and the menu;
- **away detection that sees the whole desktop** (how long since you touched
  the machine, and the screen lock on Windows and macOS), with no browser
  permission prompt;
- calls, screen sharing (its own picker), passkeys, notifications and the
  output-device picker work as in Chrome on Linux, because the
  Electron shell *is* Chromium. On Windows, calls, screen sharing and
  notifications work. Passkeys through Windows Hello are expected to work,
  because WebView2 is Chromium, but they are not tested. On macOS, calls,
  screen sharing and notifications work, and passkeys do not (see below).

**Download.** Every release carries `chalk-desktop-<version>-<os>-<arch>`
archives — `windows-x64`/`windows-arm64` (zip), `macos-arm64`/`macos-x64`
(zip with `chalk.app`), `linux-x64`/`linux-arm64` (tar.gz) — next to
`SHA256SUMS.desktop`, which is cosign keyless-signed like the other assets.
Unpack anywhere and run `chalk`; it asks for your server the first time
(`https://…` only — the session cookie is `Secure`), remembers it, and
`Ctrl/Cmd+Shift+S` switches. On Linux, `chalk --server
https://chat.example.org` skips the picker. The Windows and macOS apps have no
`--server` argument.

- **Windows** needs Windows 10 version 2004 or later with the WebView2
  runtime, which Windows 11 has. The zip is about 50 MB. Links open in the
  default browser. A tray icon has *Open chalk*, *Switch server…*, and
  *Quit chalk*, and only one instance runs per session. Idle and screen lock
  come from Windows. Calls and screen sharing work, with the WebView2 picker.
  Notifications are Windows toasts that say chalk, through a Start menu
  shortcut that the app creates. The unread count shows on the taskbar icon,
  and call pop-outs open in chalk windows. `Ctrl+Shift+S` switches the server.
  `F11` switches full screen, and the full screen button of a call fills the
  screen. `Escape` leaves the full screen of a call. `Ctrl+Q` quits.
  The app opens the server that you used last. If the app cannot reach the
  server after the page has loaded, it returns to the server screen and
  keeps the server in the list. It saves the size and position of the window
  after each move or resize.
  The release is signed with a self-signed certificate, and
  `chalk-codesign.cer` is in the zip. SmartScreen judges a download by its
  reputation with Microsoft, and a self-signed certificate builds none.
  SmartScreen checks only files that carry the mark of the web (the
  `Zone.Identifier` stream that a browser sets on a download). Explorer passes
  the mark from the zip to the files that it extracts. So the warning
  "Windows protected your PC" appears only on the first manual install from a
  downloaded zip. Select **More info**, and then select **Run anyway**. You do
  this once.

  Updates never show the warning. The updater of the native app and the
  updater of the Electron app download with their own HTTP client and unpack
  the zip themselves, so the files carry no mark. The update from the Electron
  app to the native app in v0.15.0 also arrives this way.

  To avoid the prompt on the first install, remove the mark before you
  extract the zip:

  1. Right-click the zip, and select **Properties**.
  2. Select the **Unblock** check box.
  3. Select **OK**.
  4. Extract the zip.

  Or run this command in PowerShell:

  ```powershell
  Unblock-File .\chalk-desktop-<version>-windows-x64.zip
  ```

  Trusting the certificate is optional and does not stop SmartScreen.
  Without it, Windows shows an unknown publisher. There are two ways to trust
  it. Both ways add the certificate to the Root store and to the
  TrustedPublisher store. You need both stores. TrustedPublisher alone does
  not make a self-signed signature valid, because its root is then not
  trusted.

  First way: run this command in PowerShell as administrator.

  ```powershell
  $c = "$env:TEMP\chalk-codesign.cer"; Invoke-WebRequest https://raw.githubusercontent.com/scuq/chalk/main/windows/chalk-codesign.cer -OutFile $c; if ((Get-FileHash $c -Algorithm SHA256).Hash -ne 'D4E6DF983EBF962ADDA43E11E4C73082B98A4663D990E6D678B27F0D6B8C725F') { throw 'chalk-codesign.cer does not match the fingerprint' }; certutil -addstore Root $c; certutil -addstore TrustedPublisher $c
  ```

  The command downloads the public certificate from the repository
  (`windows/chalk-codesign.cer`). It compares the SHA-256 fingerprint of the
  file with the value in the command. If the values differ, it stops with an
  error. Only then does it add the certificate to the two stores. The
  fingerprint is
  `D4:E6:DF:98:3E:BF:96:2A:DD:A4:3E:11:E4:C7:30:82:B9:8A:46:63:D9:90:E6:D6:78:B2:7F:0D:6B:8C:72:5F`.
  The log of the release job, step Sign, also prints it. To check by hand,
  compare it there.

  Second way: if you have the zip, run these commands from an administrator
  prompt in the folder that holds `chalk-codesign.cer`:

  ```
  certutil -addstore Root chalk-codesign.cer
  certutil -addstore TrustedPublisher chalk-codesign.cer
  ```

  Windows then shows the signature as valid and the publisher as chalk. The
  certificate has `CA:FALSE` and a critical code-signing-only extended key
  usage, so it cannot issue other certificates and cannot vouch for a website.
  It is still a trust decision for the whole machine. Do not turn SmartScreen
  off, because that removes the check for every download.

  If the server list is empty, the app takes over the servers of the Electron app once, with the last
  server first. It drops http addresses. These gaps exist today:
  - The app has no `--server` argument.
  - The app has no menu bar and no About dialog. The version shows on the
    server screen and in the tray tooltip.
  - The server list holds 20 servers at most, and a Release build drops
    http addresses.
  - The app does not carry over the Electron settings close-to-tray and the
    update-check choice, nor the window bounds.
  - When the native app replaces an installed Electron app, you sign in once
    again with your password and authenticator code. WebView2 does not share
    the local storage of the Electron app.
- **macOS** needs macOS 26 or later. The app is signed with a Developer ID
  and notarized, so it opens normally, with no right-click → *Open*. Passkeys
  do not work in the app (the page says so): use a browser for a passkey.
  Password + TOTP works. When the native app replaces an installed Electron
  app, you sign in once again with your password and authenticator code,
  because the Electron app's local storage does not carry over. That includes
  the local settings of that device, such as sound and theme choices, and
  the pinned contact identities. macOS asks again for camera, microphone and
  notifications. The servers of the Electron app come along, so you do not
  type the address again. *Roll Back to the Previous Version…* returns to the
  Electron app.
- **Linux** needs a tray host for the icon (KDE, XFCE, MATE have one; GNOME
  needs an AppIndicator extension — without it the window still hides on
  close and comes back by launching `chalk` again). `chalk
  --install-desktop-entry` writes a launcher entry and icon under
  `~/.local/share` pointing at wherever you unpacked it.

**Updates.** On Linux the app checks GitHub once a day. A newer
release is downloaded in the background, verified against chalk's release
key (an Ed25519 signature over the release's checksums — nothing unsigned is
ever installed) and unpacked *beside* the running version; a dialog, the tray
and the *chalk* menu then offer **Restart to update**, which starts the new
version and drops the old one on its next start. Your unpacked copy is never
modified; the new version lands next to it (or under the app's data directory
if that place is read-only). On macOS the native app updates the same way: it
checks the same signed table with the same release key, prepares the update in
the background, and offers **Restart to Update**. It also checks that the new
app has a Developer ID signature of the same team before it swaps. The new
`chalk.app` replaces the old one at the same path, so a Dock pin keeps working.
On Windows the native app checks 20 seconds after it starts and then every 24 hours. It verifies the update against the same release key. The tray then offers **Restart to update**, **Update to…**, or **Check for updates…**, and **Roll back to the previous version…**. If the running app is signed, the new one must have the signature of the same certificate.
If the folder of the app is not writable, the macOS app offers the download
and does not install. Installed Electron apps on macOS update to the native
app through their own updater. Wherever verification is not possible, the
app only tells you and links to the release page.
The version you came from is kept, and *Roll back to the previous version…*
in the *chalk* menu takes you back (that release is then never offered
again; the next one is). On macOS the entry is *Roll Back to the Previous
Version…*. *Check for updates…* is in the menu and the tray.
On Linux, both switches — close-to-tray and the daily check — are
on the server picker page (`Ctrl/Cmd+Shift+S`) under *Preferences*, or in
`desktop.json` under the app's config directory (`chalk-desktop/`). The
Windows app has the close-to-tray switch on the server screen and no
daily-check switch. The macOS app has neither switch: a close always keeps the
app running, and the daily check always runs.

## Architecture

See [docs/architecture.md](docs/architecture.md). In short: a stateless
multi-instance Go server using Postgres as both storage and pub/sub bus
(LISTEN/NOTIFY), with a Preact browser client over a JSON WebSocket
protocol ([docs/wire-protocol.md](docs/wire-protocol.md)). Each instance
holds only in-memory socket state; Postgres is the source of truth.

## Accounts and cryptography in a nutshell

In one breath: you log in with a password and a 6-digit TOTP code, you hold a
separate 24-word phrase that is the seed of your cryptographic identity, and
that identity locks your messages so only the people in a channel can read
them. **Every piece is live except the one marked not built. Messages and
attachments are end-to-end encrypted, and the server stores only ciphertext.** Here is every piece in plain language.

| Piece | What it does, plainly | Status |
|---|---|---|
| Password + Argon2id | Your password never leaves the browser. It is stretched with Argon2id (256 MiB, 3 passes) into a master key; the server only ever sees a derived proof value, and stores only a hash of that. | live |
| TOTP (RFC 6238) | A 6-digit code from your authenticator, required on **every** login — including the passkey path. Mandatory, not optional. | live |
| Passkeys (WebAuthn) | Optional convenience: unlock with your device's fingerprint/PIN instead of typing the password. Still asks for the TOTP code, so a stolen device is not an account. | live |
| Recovery phrase (24 words) | Your way back into the account if you forget the password. It **resets** your login rather than logging you in, and the server stores only a slow Argon2id hash of it. | live |
| Encryption phrase (24 words, BIP-39) | A second, separate phrase: 256 bits of randomness with a checksum, and the root of your cryptographic identity. Never leaves your browser; it is what lets a new device read your history. | live |
| PBKDF2-HMAC-SHA512 | Stretches those 24 words into a 64-byte seed (the standard BIP-39 step). | live |
| HKDF-SHA256 | Splits one seed into independent keys, so the signing key and the encryption key never overlap. | live |
| X25519 | Your encryption keypair. Two people's X25519 keys can agree on a shared secret without ever sending it — that secret wraps the keys that lock a channel's messages. | live |
| Ed25519 | Your signing keypair. Proves "this identity really is mine," and signs the X25519 key (the self-signature). It also signs every message, edit and reaction. | live |
| Self-signature | Your Ed25519 key signs your X25519 key. When someone fetches your identity, they check this signature. A substituted channel key is detected only where `CHALK_WRAP_SIG_REQUIRED` is on. It is on by default for a new deployment, and an older deployment must run `chalkctl wrapsig enable`. A server that lies at the first fetch of your identity gets its key pinned, and only the picture-word check detects that. | live |
| Space keys + AES-256-GCM | Each channel has one shared symmetric key that actually encrypts the messages, edits, reactions and attachments. It's handed to each member by wrapping it under their X25519 public key, and rotated when someone is removed. | live |
| Picture-word verification | An out-of-band check (you compare the same picture/words with someone) to be sure no one is sitting in the middle swapping keys. | live |
| Recovery phrase rotation | You can rotate the recovery phrase. It needs your password and a current TOTP code. | live |
| Encryption phrase rotation | The app has no screen to rotate the encryption phrase yet. The code to publish a rotated identity exists, and nothing calls it. | not built |
| Signed voice fingerprints | In a call, each peer's DTLS fingerprint is signed with their Ed25519 key and checked against their published identity. A mismatch aborts that peer instead of degrading to an unverified call. | live |
| TLS 1.3 | Encrypts the connection between your browser and the server, like every HTTPS site. | live |

A few deliberate choices worth knowing: every primitive above is **native
WebCrypto** — chalk bundles no cryptography library and ships no WASM. The
encryption phrase is the one and only decryption secret, so guard it like a
wallet seed: lose it and lose those messages, leak it and leak them. And two
things are explicit **non-goals**, not oversights: forward secrecy (old
messages staying safe if a key later leaks) and post-quantum resistance. The
full reasoning, threat model, and recovery design live in
[docs/threat-model.md](docs/threat-model.md) and [docs/design/](docs/design/).

## Documentation

- [docs/architecture.md](docs/architecture.md) — system overview
- [docs/wire-protocol.md](docs/wire-protocol.md) — the `chalk.v1` WebSocket protocol
- [docs/threat-model.md](docs/threat-model.md) — the trust model, and what holds today
- [docs/browser-support.md](docs/browser-support.md) — supported engines + minimum versions
- [docs/privacy.md](docs/privacy.md) — the privacy policy of the iOS app and the web client
- [docs/support.md](docs/support.md) — how to get help, recover an account, and delete it
- [docs/deployment.md](docs/deployment.md) — running it in production with `chalkctl`
- [docs/theming.md](docs/theming.md), [docs/notification-sounds.md](docs/notification-sounds.md) — client customization
- [docs/phases/PHASE-31-AUTHV2.md](docs/phases/PHASE-31-AUTHV2.md) — the password + TOTP auth design, as built
- [docs/design/](docs/design/) — design specs (multi-device, attachments, the phase-30 voice/video plan, crypto agility)
- [docs/phase-log.md](docs/phase-log.md) — the build history (what shipped, when) and roadmap

Release-by-release notes in plain language are in
[CHANGELOG.md](CHANGELOG.md); the phase-by-phase engineering history is in
[docs/phase-log.md](docs/phase-log.md). (This README intentionally doesn't
track phase status — see those instead.)

## License

BSD-3-Clause — see [LICENSE](LICENSE).

chalk's licensing has changed over its life: MIT through the 9.x series,
then GPL-3.0-or-later in phase 11a to align with the (now-removed)
@wireapp/core-crypto dependency, and — with that dependency gone after the
21-series rip-out — back to the permissive BSD-3-Clause. Relicensing was
done by the sole copyright holder; commits remain available under whichever
license was in effect when they were made.
