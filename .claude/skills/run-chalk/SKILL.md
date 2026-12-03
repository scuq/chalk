---
name: run-chalk
description: Build, launch, and drive chalk's dev stack (Postgres + chalkd + SPA). Use when asked to run or start chalk, screenshot its UI, register test users, drive the mobile view, or verify a change in the real app with Playwright.
---

chalk is a self-hosted E2E-encrypted chat: a Go server (chalkd) serving an
embedded Preact SPA. Launch the stack with `tools/dev.sh` (plus the env
below), then drive the real UI with
`.claude/skills/run-chalk/driver.mjs` — a Playwright script that registers a
fresh user through the full auth-v2 signup (password + TOTP it computes
itself + identity phrase) and lands in the chat UI. There is no shortcut
session cookie: auth v2 has no unauthenticated path and no seeded loggable
users, so registering a fresh user IS the login recipe.

All paths are relative to the repo root.

## Prerequisites

Docker (for Postgres), Go 1.27, Node 22 — all already present on this
machine. One-time driver setup (this skill has its own Playwright install, because the
driver and probes resolve it from the skill directory):

```bash
cd .claude/skills/run-chalk && npm install && npx playwright install chromium && cd -
```

## Run the stack

`tools/dev.sh` brings up (or reuses) the `chalk-dev-pg` Postgres container,
builds the SPA + chalkd, migrates, and runs chalkd in the foreground on
`127.0.0.1:8443`. It does NOT set `CHALK_TOTP_ENC_KEY`, without which
signup 500s — so wrap it:

```bash
# TOTP secrets are AES-encrypted under this key; reuse the same key across
# restarts or previously registered users' TOTP secrets stop decrypting.
KEY_FILE=~/.cache/chalk-dev-totp-key
[ -f "$KEY_FILE" ] || { mkdir -p ~/.cache; head -c 32 /dev/urandom | base64 > "$KEY_FILE"; }

make dev-turn-up    # optional: coturn, enables voice
make dev-mail-up    # optional: mailpit SMTP sink, UI on :8025

CHALK_TOTP_ENC_KEY="$(cat "$KEY_FILE")" \
CHALK_OPEN_REGISTRATION=1 \
CHALK_VOICE_ENABLED=true CHALK_TURN_URLS=turn:localhost:3478 CHALK_TURN_SECRET=devsecret \
CHALK_SMTP_HOST=localhost CHALK_SMTP_PORT=1025 \
CHALK_PUBLIC_URL=http://127.0.0.1:8443 \
tools/dev.sh
```

Run it in the background and poll for readiness (first run builds
everything — allow ~2–3 min):

```bash
timeout 180 bash -c 'until curl -sf http://127.0.0.1:8443/api/auth/config >/dev/null; do sleep 2; done'
```

To run the stack with push and the sealed channel, make two files once.
The first holds a stable server identity key.
The second holds a dev VAPID pair, as the lines `PRIV=...` and `PUB=...`.
The private key is the raw 32 bytes and the public key is the 65-byte uncompressed point.
Both are unpadded base64url.

```bash
head -c 32 /dev/urandom | base64 -w0 > ~/.cache/chalk-dev-server-id-key

t=$(openssl ecparam -name prime256v1 -genkey -noout | openssl ec -text -noout 2>/dev/null)
priv=$(echo "$t" | awk '/priv:/{f=1;next}/pub:/{f=0}f' | tr -d ' :\n' | sed 's/^00\(.\{64\}\)$/\1/')
pub=$(echo "$t" | awk '/pub:/{f=1;next}/ASN1/{f=0}f' | tr -d ' :\n')
b() { echo -n "$1" | xxd -r -p | base64 -w0 | tr '+/' '-_' | tr -d '='; }
printf 'PRIV=%s\nPUB=%s\n' "$(b $priv)" "$(b $pub)" > ~/.cache/chalk-dev-vapid
chmod 600 ~/.cache/chalk-dev-vapid
```

Then add these variables to the `tools/dev.sh` command above:

```bash
CHALK_SERVER_ID_KEY="$(cat ~/.cache/chalk-dev-server-id-key)" \
CHALK_PUSH_ENABLED=true \
CHALK_VAPID_PUBLIC_KEY="$(sed -n 's/^PUB=//p' ~/.cache/chalk-dev-vapid)" \
CHALK_VAPID_PRIVATE_KEY="$(sed -n 's/^PRIV=//p' ~/.cache/chalk-dev-vapid)" \
CHALK_VAPID_SUBJECT=mailto:admin@cyberdyne.example \
```

Stop / restart:

```bash
lsof -ti:8443 -sTCP:LISTEN | xargs -r kill   # chalkd only; PG container stays up
make dev-down                                 # remove the PG container too
```

`CHALK_DEV_SKIP_NPM=1 CHALK_DEV_SKIP_BUILD=1` skips the rebuilds when only
restarting — but see Gotchas: any web/ change needs BOTH rebuilds.

## Drive it (agent path)

```bash
node .claude/skills/run-chalk/driver.mjs             # register user → chat UI → screenshot
node .claude/skills/run-chalk/driver.mjs --mobile    # same, under iPhone 14 emulation
node .claude/skills/run-chalk/driver.mjs --friend    # + 2nd user, friend them, create channel, send message
```

| flag | what it does |
|---|---|
| `--mobile` | iPhone 14 emulation (390×664, DPR 3, touch, `hover: none`) — the mobile CSS keys off coarse-pointer, not just width |
| `--friend` | registers a second user, friends the two (directory one-click add + accept), creates a channel, sends a message |
| `--base URL` | target another instance (default `http://localhost:8443`) |

Screenshots + `credentials.txt` (username/password of the created users, for
manual follow-up or a second run) land in `/tmp/chalk-driver/`.

The driver is also the template for custom flows: `register()` gets you an
authenticated page object; testids for the main surfaces are in the
`--friend` branch (phone: `zucker-add-friend`, `zucker-new-channel`,
`zucker-row`, `zucker-back`; desktop: `sidebar-new`; `composer-input`,
`message-menu` via touch long-press…), more in `test/e2e/*.spec.ts`.
On the phone, `zucker-add-friend` and `zucker-new-channel` sit in the "more"
sheet of the bottom bar. Scripts call `openMore` first (the helper in
`driver.mjs`).

## Custom probes

One-off "how does the UI actually behave" scripts go in **one fixed place**:
`.claude/skills/run-chalk/probes/ui.mjs`, rewritten per investigation. It is
gitignored and allowlisted, so the run costs no permission prompt:

```bash
node .claude/skills/run-chalk/probes/ui.mjs            # from the repo root
```

That only stays true if the command remains a single segment — every part of a
compound command has to be permitted, so one `cd`, `rm` or `| tail` puts the
prompt back. Hence the conventions:

- **No `cd`, no `cp`.** Node resolves `playwright` by walking up from the
  script's own directory into `run-chalk/node_modules/`; writing the probe
  anywhere else (a `/tmp` scratchpad) is what used to force both.
- **The probe owns its output dir.** `rmSync('/tmp/chalk-probe', {recursive:
  true, force: true})` + `mkdirSync` at the top — never `rm -rf` on the command
  line. One dir over from the driver's `/tmp/chalk-driver/`, so a probe never
  clobbers driver screenshots.
- **Print a short summary, log verbosely to a file.** Write the noise to
  `/tmp/chalk-probe/probe.log` and read that if needed, instead of `| tail -N`.
- **Crib from `driver.mjs`, don't import it** — it is a top-level script that
  registers a user on load, not a module.

A probe worth keeping earns a topic name, a commit beside `readme-shots.mjs`,
and its own entry in `.claude/settings.json`. `probes/` itself stays
gitignored — it is one scratch slot, rewritten per investigation, so anything
committed from it would describe whatever question came last.

## Kept scripts (same dir, all committed)

| script | what it holds |
|---|---|
| `readme-shots.mjs` | regenerates `docs/screenshots/` for the README — three users (handles from `README_USER_A`, `README_USER_B`, `README_USER_C`), a staged conversation, reaction + thread, a voice room with fake cameras, eight shots: desktop dark and light, thread, phone conversation, phone list, voice desktop dark and light, phone call. The voice shots need chalkd with `CHALK_VOICE_ENABLED=true`, `CHALK_TURN_URLS=turn:localhost:3478`, `CHALK_TURN_SECRET=devsecret`, and `make dev-turn-up`; without voice the script skips them and says so. Header says how to re-run it (fresh handles needed) |
| `unread-landing.mjs` | the 79-2 repro: where opening a channel puts the view, across a real attachment decrypt on a phone-shaped viewport |
| `reentry-landing.mjs` | 79-10: the zucker second-visit landing on a phone-shaped viewport. Records every write to the scroller offset, so it shows the window in which a landing write had not taken effect. 5 checks (five entries) |
| `follow-bottom.mjs` | 143-4a: a reader at the bottom stays there while rows grow, with and without a scroll event, under a touch and with a wheel. A reader who scrolls up stays there. 31 checks. Run it with `CHALK_BASE` set |
| `parking-privacy.mjs` | 53-4/53-5: asks the computed style whether the privacy screen blurs every shell child except the parked pane, and whether F9's guard and the way back behave. 15 checks |
| `roster-order.mjs` | 114: the roster's order, driven end to end — the group header menu, the channel menu's order row, a mouse drag within a group and across into another, Escape, and the order surviving a reload. Its header carries the two things that make pointer probes work here (the avatar nudge's backdrop, the intermediate mouse move). 14 checks |
| `thread-refresh.mjs` | 42-10: cuts A's websocket, has B reply in a thread, and asks whether the pane catches up — reopened and left open, desktop and mobile. Its header carries the finding that makes it work: `setOffline()` does not touch an established WebSocket, so it takes `routeWebSocket` to stage this at all. 8 checks |
| `flair-demo.mjs` | 115: not a probe — a scene. A headed window signed in as you, four bots chatting in bursts, one flipping away/online, one DMing you, three wearing frames; runs until killed. The `flair-demo` skill is its front door |
| `sw-push.mjs` | 65-6: registers `/sw.js` on the dev stack, delivers pushes through CDP `ServiceWorker.deliverPushMessage`, and reads `getNotifications()`. It holds the title, body, tag, icon, and open target, a replaced tag, the generic notification, and a page that still loads. Needs `chromium.launch({ channel: "chromium" })`, because the default headless shell has no notification permission. `notificationclick` is not covered. 11 checks |
| `push-page.mjs` | 65-9: the page side of web push. Registers two users, the second as a friend on an iPhone 14 device descriptor, to create two channels. It tests 12 things. The page registers `/sw.js` after welcome. A session that did not opt in has no browser subscription. Reconcile drops a leftover browser subscription. A `chalk-open` message opens the channel. The push toggle in Settings > notifications starts off. Turning it on subscribes and uploads. The scope and the toggle survive a reload. A message from the second user arrives as a real push notification through FCM while no chalk page of the first user is open. On the phone, a click opens the chat screen from the list. A cold start at the worker's URL (`/?open=<id>`) opens the chat and removes the query from the address. Logout drops the browser subscription. The console shows no push errors. It closes the avatar nudge on both accounts and the friends panel. Needs chalkd with push on and the sealed channel, and the dev VAPID pair. Uses a persistent profile in `/tmp/chalk-probe/profile`. Steps go to `/tmp/chalk-probe/steps.log`. 12 checks |
| `identity-pins.mjs` | 142: two browsers against its own chalkd on port 8446 and its own database `chalk_pins_e2e`. It removes both at the end. Needs the `chalk-dev-pg` container and a built `bin/chalkd`. Run `node .claude/skills/run-chalk/identity-pins.mjs`. `CHALKD=<path>` runs another binary. `--only-messages` stops after the section for messages, remove, rotate, and add again. `--skip-takeover` leaves out the section for a device id of another account. Covers messages, edit, delete, reaction, upload, thread reply, voice, voice with a replaced identity (section 4b), the key-changed warning, the identity wall, the confirm, the reload with a new device id, and two accounts in one browser. Every check must print PASS. 51 checks. Output goes to `/tmp/chalk-pins/` |
| `ui-sweep.mjs` | 133: screenshots and measures the UI. Fifteen themes on the shell, the composer and keyboard focus, phone width, and the voice room with up to eight users (a `CLIPPED` line when a tile passes the stage edge). With `--headed` it is a demo and runs until killed. The `ui-sweep` skill is its front door |

Each exists because the assertion needs a real browser and `web/test.mjs` has
no DOM; the pure halves live in `*.test.ts` beside the source.

## Run (human path)

Same launch line, then open `http://localhost:8443/` in a browser and
register via "create an account" (open registration is on). TOTP: paste the
shown base32 secret into any authenticator app. Ctrl-C stops chalkd.

## Test

```bash
go build ./... && go vet ./... && gofmt -l .   # gofmt output must be empty
go test ./...
cd web && npx tsc --noEmit && node test.mjs && node build.mjs   # 815 tests, 0 fail (2026-07-31)
```

## Gotchas

- **`CHALK_TOTP_ENC_KEY` unset → signup silently 500s.** The wizard shows a
  bare "HTTP 500" banner; chalkd stderr has the real message. `tools/dev.sh`
  never sets it. Keep the key stable across restarts (hence the key file).
- **Without `CHALK_SERVER_ID_KEY` the connection is plaintext, and push looks dead.**
  The page push code does nothing on an unsealed connection. This is by
  design: push frames travel only on the sealed channel.
- **Chrome refuses the Push API in an incognito context.** The default
  Playwright `newContext` is such a context. Use `launchPersistentContext`, as
  `push-page.mjs` does.
- **The `test/e2e` specs cannot get past the sign-in card.** The identity gate
  needs WebCrypto Ed25519 (Chromium ≥ 137). `test/e2e` now pins Playwright
  1.64.1 (Chromium 156). Its specs predate auth v2 and need an authenticated
  context or a second seeded instance, so they fail at the sign-in card or on
  a hard-coded port. Use this skill's driver for anything past the sign-in card.
- **A fresh account cannot create a channel.** `create-modal-submit` is
  disabled with zero friends and requires ≥1 member selected. Use
  `--friend`, which does the two-user dance.
- **`CHALK_DEV_SKIP_NPM=1` also skips the web build.** In `tools/dev.sh` it
  skips the whole SPA step, not only `npm install`. The old `web/dist` stays,
  so a change in `web/src` does not reach the binary.
- **The web bundle is embedded in the chalkd binary** (`embed.go`). A CSS/TS
  change is not served until `node build.mjs` AND a chalkd rebuild+restart —
  rerunning `tools/dev.sh` without the SKIP vars does both.
- **Two overlays block clicks at an unknown time after sign-in.** The "what's new" note and the avatar nudge open late, and their backdrops block every click. The probes close them with `addLocatorHandler`, dispatch the click event, and set `noWaitAfter: true`. `roster-order.mjs` also turns chaos mode off, because it checks the grouped roster.
- **The signup password step takes tens of seconds.** Client-side Argon2id
  at 256 MiB; the driver waits up to 120 s. Don't shorten that timeout.
- **Use `http://localhost:8443` in the browser, not `127.0.0.1`.** WebAuthn
  RP origins default to localhost; the server banner printing 127.0.0.1 is
  fine for curl but passkey flows care.
- **Mobile layout needs touch emulation, not a narrow window.** The mobile
  rules key off `(hover: none)` / `(pointer: coarse)` — use a Playwright
  device descriptor (`--mobile`), not just a small viewport.

## Troubleshooting

- **Signup banner "HTTP 500"** → `CHALK_TOTP_ENC_KEY` missing (see Gotchas).
- **Driver: "chalkd not reachable"** → start the stack first; poll line above.
- **`bind: address already in use` on 8443** → a previous chalkd is still
  listening: `lsof -ti:8443 -sTCP:LISTEN | xargs -r kill`.
- **Stuck at the sign-in card / identity gate in a script** → the browser
  lacks Ed25519 (Chromium < 137). Use a Chromium ≥ 137 install such as this skill's.
- **"postgres did not become ready"** → `docker logs chalk-dev-pg`; the
  container survives reboots stopped — `docker start chalk-dev-pg` or just
  rerun `tools/dev.sh`.
