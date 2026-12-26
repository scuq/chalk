# Phase 128 — toolchain and dependency refresh

**Status:** all six slices built. Slices 128-1 to 128-5 were built on 2026-10-31
and shipped. Slice 128-6 was built on 2026-12-26 and ships in v0.16.3. These
steps
passed on go1.27.3 for the first three slices:
`go build`, `go vet`, `gofmt -l`, the Go suite without the database
variables, `tsc --noEmit`, `node test.mjs`, `node build.mjs`, and a docker
build of `docker/Dockerfile`. With the database variables set, `internal/auth`
passed and `test/integration` failed 64 tests. The same 64 tests fail at HEAD
on go1.25.12 against the same dev database. The cause is the dev database,
not the toolchain: it does not contain the fixture users from
`fixtures/users.sql`. The test that looks for the bob fixture fails with
"not found". The same 64 tests failed the same way after 128-2, so the module
bumps did not change the result. Slice 128-5 passed the desktop chain
(`tsc --noEmit`, `node test.mjs`, `node build.mjs`). The verification of
slice 128-6 is in its own block below.

**Tags:** `#toolchain` → `tools/where.sh -g toolchain`

## The problem

An audit on 2026-10-31 compared every pin against go.dev, proxy.golang.org,
npm, and releases.electronjs.org. Three build inputs were past end of life:

- Go 1.25. Only Go 1.27.3 and Go 1.26.10 receive security fixes.
- Node 20. It reached end of life on 2026-04-30.
- Alpine 3.20 in the dev image runtime stage.

Several modules and packages were also behind their latest release.

## The design

chalk refreshes pins by hand, in numbered slices. Each bump is verified and
recorded. One slice changes one kind of input.

128-1 changes the build toolchain only:

- `go.mod` moves from `go 1.25.12` to `go 1.27.3`. CI reads the Go version
  from `go.mod` (`go-version-file`), so `go.mod` is the single source.
- `docker/Dockerfile` and `docker/Dockerfile.dev` move from
  `golang:1.25-alpine` to `golang:1.27-alpine`.
- Both Dockerfiles move from `node:20-alpine` to `node:24-alpine`. The web job
  in `.github/workflows/ci.yml` moves `node-version` from '20' to '24'. The
  desktop job in the release workflow already used Node 24.
- The runtime stage of `docker/Dockerfile.dev` moves from `alpine:3.20` to
  `alpine:3.24`.
- The developer floor is Node 22, the oldest supported LTS. The build image
  uses Node 24. Node 22 is LTS until 2027-04-30, Node 24 until 2028-04-30.
  Node 26 became LTS on 2026-10-28.
- The production runtime `gcr.io/distroless/static-debian12:nonroot` does not
  change. It is still supported.

128-2 changes Go module pins only:

- `coder/websocket` moves from 1.8.13 to 1.8.15, `jackc/pgx/v5` from 5.9.2 to
  5.12.0, and `golang.org/x/crypto` from 0.51.0 to 0.58.0.
- `go mod tidy` moves four indirect modules: `jackc/puddle/v2` from 2.2.2 to
  2.2.3, `golang.org/x/sync` from 0.21.0 to 0.24.0, `golang.org/x/sys` from
  0.44.0 to 0.49.0, and `golang.org/x/text` from 0.39.0 to 0.43.0.
- `go-webauthn` does not change. Slice 128-3 moves it.
- pgx 5.12.0 (2026-10-30) fixes two high-severity vulnerabilities: SQL
  injection in simple-protocol batches (GHSA-j38q-h3ph-jjpq) and a bypass of
  `require_auth` and `channel_binding=require` (GHSA-95fj-3fxw-g62g). chalk
  uses no simple protocol, no batches, and neither setting. It was not exposed.
  It now carries the fixed version.

The review of chalk code covered three behavior changes in these releases.
None applies to chalk:

- pgx 5.11.0 and 5.12.0 require mocks of `pgx.Rows` and `BatchResults` to add
  `TypeMap` and `Tx`. chalk sets no `QueryExecMode`, calls no `SendBatch`, and
  has no custom `pgx.Rows` or `BatchResults` implementation.
- pgx 5.11.0 replaced the connection-URI parser with a parser that matches
  libpq exactly. The database URLs of `chalkctl` carry base64url passwords
  (letters, digits, `-`, and `_`), so the new parser accepts them unchanged.
- `coder/websocket` 1.8.14 changed the origin-scheme comparison. `websocket.Accept`
  in chalk sets only `Subprotocols`, so the change has no effect.

pgx 5.10.0 also hardened the binary decoders against malicious servers. pgx
5.11.0 changed text-format `timestamptz` scans to `time.Local`. Neither change
needed a code change in chalk.

The Go 1.26 and 1.27 release notes show nothing that touches chalk code
paths. These changes are worth knowing:

- `encoding/json` uses the json/v2 implementation. Behavior is preserved. A
  GODEBUG setting restores the old implementation.
- Timer channels are always unbuffered. The `asynctimerchan` setting is gone.
- Key generation in `crypto` always uses the operating system random source.
- TLS 1.2 is the minimum version, whatever the `go.mod` version is.

128-3 moves the passkey library only:

- `go-webauthn/webauthn` moves from 0.17.3 to 0.18.2. The indirect modules
  `go-webauthn/x` (0.2.5 to 0.3.1) and `fxamacker/cbor/v2` (2.9.2 to 2.9.4)
  follow. `descope/virtualwebauthn` 1.0.5 does not change.
- Version 0.18.0 (2026-08-27) has a `MIGRATION.md` with breaking changes.
  `go build` and `go vet` were clean with no code change. chalk sets only
  `RPID`, `RPDisplayName`, and `RPOrigins` on the config. It uses only the
  library option `WithAuthenticatorSelection`, so the change that lets an
  option return an error does not reach it. It passes no extensions and reads
  no extension outputs. It never imports the `metadata`, `webauthncose`, or
  `webauthncbor` packages. It stores credentials as explicit columns
  (`credential_id`, `public_key`, `sign_count`, `transports`, and flags), not
  as JSON. It keeps the ceremony `SessionData` only in the in-memory
  `CeremonyCache`. The changed `SessionData` shape and the new
  `Credential.Extensions` field therefore need no storage change.

The review covered four behavior changes. None needed a code change:

- The library now rejects an `RPID` that is not a domain string. The chalk
  default is `localhost`, and in production it equals the deployment domain from
  `chalkctl`. Both pass. An IP address as `RPID` now fails in `webauthn.New`,
  that is at `chalkd` startup, with a clear error.
- Registration now also rejects a credential that is not backup-eligible but
  reports itself backed up. The stored `UserVerified` flag latches on an
  assertion. The BE/BS persistence (migration 0042, `adoptLegacyFlags`) does
  not change. `TestSyncedPasskeyLoginEndToEnd` and
  `TestLegacyPasskeyFlagsAdoptedOnLogin` pass.
- A credential response must carry `rawId` equal to `id`. Browsers always send
  both.
- A ceremony that an older version serialized does not matter. Sessions live
  only in memory and end with the process.

One change is deliberate. By default, v0.18 rejects any client extension output
that the relying party did not request. chalk requests no extensions, but the
web client posts `getClientExtensionResults()` back unchanged. A third-party
passkey provider (a browser extension or a platform authenticator) can return
an output such as `credProps` unprompted. The default would fail the passkey
sign-in of that user and protect nothing, because chalk reads no outputs.
`internal/auth/service.go` therefore sets `ExtensionsUnsolicitedOutputPolicy`
to `protocol.UnsolicitedOutputPolicyIgnore` in the `webauthn.Config`.

Revisit this policy when chalk first requests and reads an extension. The
candidate is the PRF-based passkey KEK described in PHASE-31. Then restore the
recommended default, which rejects unsolicited outputs.

The new test `TestUnsolicitedExtensionOutputIsIgnored` in
`internal/auth/passkey_extensions_test.go` registers and then signs in with
`virtualwebauthn` responses. The `clientExtensionResults` of these responses
carry an unrequested `credProps` output. The test needs
`CHALK_TEST_DATABASE_URL`, like the other end-to-end tests. Without the policy
line it failed with status 400 and the message "Client returned the credProps
extension output which was not requested". With the policy line it passes.

The real-browser test passed on 2026-10-31. A Playwright probe ran against
the dev stack and used the Chromium virtual authenticator through the CDP
WebAuthn domain. It registered a user and added a passkey in the profile panel,
with a step-up that used the password and a TOTP code.
`/api/auth/passkeys/add/finish` returned 200. The probe signed out and signed
in with the passkey. `/api/auth/authenticate/finish` returned 200 with
`totp_required`. The probe then completed the TOTP step. Seven of seven steps
passed.

128-4 moves the npm pins only:

- In `web/`, `@mediapipe/tasks-vision` moves from 1.0.1 to 1.2.0. It is the
  segmentation runtime for the video background blur. Releases 1.1.0, 1.1.1,
  and 1.2.0 ship new WASM binaries and a JavaScript fix that prevents
  overlapping WASM embedding calls. `fake-indexeddb` moves from 6.2.5 to 6.2.7.
  It is used only in tests.
- `web/src/voice/camera-blur.ts` uses `FilesetResolver.forVisionTasks` and
  `ImageSegmenter.createFromOptions`. Both are unchanged. `web/build.mjs`
  copies `wasm/vision_wasm_internal.js` and `wasm/vision_wasm_internal.wasm`
  out of the package. Both files are still at those paths. The `mediapipe-<hash>`
  directory of the built bundle has a new hash, because the WASM changed.
- In `test/e2e/`, `@playwright/test` moves from 1.56.1 to 1.64.1, which bundles
  Chromium 156.0.8078.4. `typescript` moves from 5.6.3 to 7.0.2, the same
  version as in `web/`. `@types/node` moves from ^22 to ^24.19.2, which matches
  the Node 24 build image.
- `test/e2e/tsconfig.json` has one new line: `"types": ["node"]`. TypeScript 7
  no longer includes every installed `@types` package by itself. Without the
  line, `tsc --noEmit` reported TS2591 "Cannot find name 'process'" in every
  spec. TypeScript 5.6.3 passed with the old config.
- `npm audit` reports 0 vulnerabilities in `web/` and `test/e2e/`.

The web chain passed: `tsc --noEmit`, `node test.mjs`, and `node build.mjs`. A
docker build of `docker/Dockerfile` passed with the new lockfile. In
`test/e2e/`, `npx tsc --noEmit` passed after the `tsconfig.json` line. The Go
build, `go vet`, and `gofmt -l` did not change and are clean.

The e2e suite ran against the dev stack with Playwright 1.64.1. The result was
7 failed, 3 skipped, and 0 passed. This is the same state as before the bump.
The browser version is not the cause. The specs predate auth v2:

- `smoke.spec.ts` expects an unauthenticated status bar and never sees one.
- `mobile.spec.ts` throws on purpose at the sign-in card with "this spec needs
  an authenticated context".
- `channels.spec.ts` and `multitab.spec.ts` go to a hard-coded second instance
  at 127.0.0.1:38679. Nothing serves that address.
- `admin.spec.ts` skips if `CHALK_ADMIN_BOOTSTRAP_TOKEN` is not set.

The driver and probes in `.claude/skills/run-chalk/` are the working browser
path.

128-5 moves Electron only:

- In `desktop/`, `electron` moves from 43.4.1 to 45.2.1 (released 2026-10-30).
  The `allowScripts` key moves from `electron@43.4.1` to `electron@45.2.1`.
  Electron 45.2.1 embeds Chromium 156.0.8078.75 and Node 24.22.1. Electron
  43.4.1 had Chromium 150.0.7871.224 and Node 24.18.1. The 43 line is still
  patched at 43.8.6, but it loses support when Electron 46 ships. Electron 46
  is in alpha.
- `npm install` does not download the Electron binary while the `allowScripts`
  key names the old version, because the postinstall stays blocked until the
  key matches. Run `node node_modules/electron/install.js` by hand to get
  it. PHASE-104 notes the same step for other reasons.

The audit of the desktop lockfile had 8 findings before this slice. One of
them was Electron 43 itself. `npm audit fix` without `--force` moved the
transitive `brace-expansion` and `undici` inside the `@electron/packager`
tree. After the bump and the fix, 5 moderate findings remain. All are `glob`
and `minimatch` under `@electron/asar` inside `@electron/packager` 20.3.0. The
only fix that npm offers is a downgrade to `@electron/packager` 18.4.4, which
is a breaking change. The findings stay until the packager releases a version
with a newer `glob`. Both packages run only at packaging time on the release
runner. They are not in the shipped app. `npm audit` in `web/` and
`test/e2e/` still reports 0 vulnerabilities.

The review of the Electron 44 and 45 breaking changes against `desktop/src`
found that none applies:

- The sandboxed preload (`desktop/src/preload.ts`) uses no `Buffer`,
  `setImmediate`, or Node module shims. It uses only `process.argv` and
  `process.platform`, and both remain.
- Screen share goes through `setDisplayMediaRequestHandler` with
  `desktopCapturer` sources. Electron 45 did not change this flow.
  `display-capture` is already in the permission allowlist
  (`desktop/src/permissions.ts`).
- Every window is already sandboxed with `contextIsolation`. This includes the
  pop-out children from `setWindowOpenHandler`. The Electron 45 change that
  sandboxes the children of unsandboxed windows therefore does not reach
  chalk.
- chalk does not use `safeStorage`, the `clipboard` module, `net.request`, or
  `contentTracing`.
- Electron 44 dropped macOS 12, Windows ia32, Linux armv7l, and the Unity
  desktop. chalk targets none of them.

The desktop chain passed: `npx tsc --noEmit`, `node test.mjs` (63 passed, 0
failed), and `node build.mjs`. The Go build, `go vet`, and `gofmt -l` did not
change and are clean. The web chain did not change.

The real-shell probe ran on 2026-10-31. It used Playwright `_electron` with
the shell started with `--server http://localhost:8443` against the dev stack
and a new `XDG_CONFIG_HOME`. Six of six substantive tests passed:

- The runtime reported electron 45.2.1, chrome 156.0.8078.75, and node
  24.22.1.
- The shell loaded the sign-in card of the server.
- A user registered inside the shell through the full auth-v2 signup and
  reached the chat.
- The preload bridge was exposed under the sandbox.
- The Document Picture-in-Picture API was absent, so the 104-6 switch still
  works on Chromium 156.
- `window.open('', …, 'popup,width=420,height=320')`, the plain pop-up path of
  the call pop-out, opened a second shell window of 420×357.

The run logged one console error: a 404 on `/api/server-identity`. The server
answers 404 on purpose when it has no identity key configured, and the dev
stack has none. It is not an Electron matter.

128-6 is the refresh of December 2026. It moves pins in every part of the
repository, except the native iOS and macOS projects:

- `go.mod` moves from `go 1.27.3` to `go 1.27.5`. CI and the release read the
  version through `go-version-file`. `docker/Dockerfile` keeps
  `golang:1.27-alpine`.
- The direct Go modules `coder/websocket`, `jackc/pgx/v5`, and
  `golang.org/x/crypto` move to the versions in the Versions table. The
  indirect modules move with them.
- `go-webauthn/x` stays at 0.3.1 on purpose. `go get -u` raised it to 0.4.1,
  but `go-webauthn/webauthn` 0.18.2 is the latest release, and it requires
  0.3.1. The passkey sign-in is the sensitive path (see the webauthn entry in
  `CLAUDE.md`). The indirect module therefore stays at the version that its
  direct user was released with.
- In `web/`, `@mediapipe/tasks-vision` moves from 1.2.0 to 1.5.0. The owner
  chose to include it. `hash-wasm` (Argon2id for sign-in), `fake-indexeddb`
  (tests only), and `typescript` also move. The MediaPipe runtime goes into a
  new hashed directory, so browsers do not keep the cached 1.2 files.
- In `desktop/`, `electron` moves from 45.2.1 to 45.8.2, and
  `@electron/packager` from 20.3.0 to 20.3.1. The `allowScripts` key follows
  `electron@45.8.2`.
- `npm audit fix`, without `--force`, cleared the audit findings in the
  desktop build tooling: `cross-spawn` (critical, command injection on
  Windows), `glob`, `minimatch`, and `semver`. It changed only
  `desktop/package-lock.json`. The findings were older than this slice. The
  deferred item about five moderate findings (128-5) is closed. `npm audit`
  reports 0 vulnerabilities in `web/`, `desktop/`, and `test/e2e/`.
- In `test/e2e/`, `@playwright/test` moves to 1.66.1, `@types/node` to
  24.19.5, and `typescript` to 7.1.2. `@types/node` stays on 24, the same major
  version as Node 24 in CI. The driver of the `run-chalk` skill moves to
  `@playwright/test` ^1.66.1, which has Chromium headless shell 161.
- In `windows/`, the NuGet package `Microsoft.Web.WebView2` moves from
  1.0.4370.26 to 1.0.4443.33.
- The runtime stage of `docker/Dockerfile` moves from
  `gcr.io/distroless/static-debian12:nonroot` to
  `gcr.io/distroless/static-debian13:nonroot`. The owner chose it. It closes
  the deferred item from 128-1.

These steps passed:

- `go build`, `go vet`, `gofmt -l` (empty), and `go test -race ./...`.
- `test/integration` with `-race`. It ran against a scratch database that
  `chalkd --migrate-only` migrated and `fixtures/users.sql` filled. Without the
  fixtures, 58 tests fail, before and after the update, for the reason
  given at the top of this document. The count of 58 comes from the current
  suite, so it differs from the older count of 64.
- In `web/`: `tsc --noEmit`, `node test.mjs` (2354 passed), and
  `node build.mjs`.
- A browser probe in Chromium with a fake camera. It turned on "blur my
  background" and started the camera preview in the media settings. The three
  MediaPipe files loaded with status 200. The preview showed the blurred
  picture, with no error. Segmentation settled at about 19 ms of a 50 ms
  budget.
- In `desktop/`: `tsc --noEmit`, `node test.mjs` (65 passed), `node build.mjs`,
  and `node package.mjs --platform linux --arch arm64`, which packaged with
  Electron 45.8.2.
- In `test/e2e/`: `tsc --noEmit`.
- `docker build -f docker/Dockerfile` on distroless Debian 13. `chalkd
  --version` runs in the image.

These steps did not run on the build machine:

- The Windows app. The machine cannot build it. The `windows` job of CI
  (build with warnings as errors, then the tests) built it instead. See the CI
  part below.
- The iOS and macOS apps. No native dependency changed. The WebRTC update is
  deferred.

128-6 also fixed the CI workflow (`.github/workflows/ci.yml`). CI runs only on
manual dispatch, so its faults stayed unseen. The first dispatch for 128-6
failed in the `lint` job. These changes followed:

- The `lint` job ran `find bootstrap -name '*.sh'`, but the `bootstrap/`
  directory no longer exists. `find` failed, shellcheck got no files, and it
  exited with 123. The step is now named `shellcheck`. It checks every tracked
  shell script with `git ls-files -z '*.sh' | xargs -0 shellcheck -x`.
- shellcheck 0.12.0 reported six SC2337 warnings. They were in
  `tools/reset-db.sh`, `tools/psql.sh`, `tools/macos-native-package.sh`,
  `tools/dev.sh` (two), and `tools/dev-reset-with-auth.sh`. With `pipefail`,
  `cmd | grep -q` can fail at random. `grep -q` exits on the first match, and
  the upstream command can then die of SIGPIPE. Each pipe became
  `grep -q PATTERN <<<"$(cmd)"`. The scripts are bash. The macOS script also
  runs on bash 3.2, which has here-strings. shellcheck 0.12.0 is now clean on
  all 13 tracked scripts. The CI runner has shellcheck 0.11.0, which this
  slice did not run.
- The `integration` job never had a working run. It did not migrate the
  database, and it did not load `test/integration/fixtures/users.sql`, which
  the suite needs. The job has a new step before the tests, named "migrate and
  load the fixture users". It builds `chalkd`, runs `chalkd --migrate-only
  --tls-mode=off` with a random `CHALK_TOTP_ENC_KEY`, and loads the fixtures
  with `psql -v ON_ERROR_STOP=1`. This is the procedure that passed locally.
- The second dispatch failed in the `lint` job with `embed.go:32:12: pattern
  all:web/dist: no matching files found`. `embed.go` has `//go:embed
  all:web/dist`, so `go vet`, `go test`, and `go build` need `web/dist`. The
  three Go jobs (`lint`, `unit`, `integration`) never built the web bundle.
  Each job now has a step named "placeholder web bundle" after `setup-go`. It
  writes a one-line `web/dist/index.html`. No Go test reads the real bundle,
  because the SPA tests in `internal/server/spa_test.go` use an in-memory
  `fstest.MapFS`. The Dockerfile and the release workflow still build the real
  bundle. On a clean `git archive` export with only the placeholder, `go vet`,
  `gofmt`, `go test -short ./...`, and the `chalkd` build passed.
- `govulncheck ./...` (the `unit` job runs it) reports "No vulnerabilities
  found" on go1.27.5 with the updated modules. It ran in the
  `golang:1.27-alpine` container, because the build machine mixes a system Go
  1.26 with the toolchain switch of the module.
- The third dispatch passed `lint`, `windows`, and `build-image`. The `unit`
  job failed in `TestCaddyfileMaintenanceServesTheNotice`
  (`internal/chalkctl/maint_test.go`) with "docker port: exit status 1". The
  test starts a `caddy:2-alpine` container with Docker. If `docker port` fails,
  the container had already exited. The test started it with `--rm`, so its
  logs were gone. The test passes locally with caddy v2.11.7 and with v2.11.9,
  the current `2-alpine`. The cause is therefore on the GitHub runner. The
  cause is unknown. These changes followed:
  - The test skips with `-short`, because it starts a container and is not a
    unit test. The `unit` job runs `go test -short`. The local verify chain,
    `go test ./...` without `-short`, still runs the test.
  - The test no longer starts the container with `--rm`. The cleanup removes
    the container. If `docker port` fails, the test prints `docker logs`, so a
    later failure shows the reason.
  - Open point: run the test once on a runner without `-short` to read the
    caddy logs.
- `internal/chalkctl/metrics_test.go` is the only other test that uses Docker.
  It skips when the dev Postgres container does not run. That is always the
  case in CI.

CI dispatch results:

- The `windows` job passed on WebView2 1.0.4443.33. It built with warnings as
  errors, and the tests passed.
- The third dispatch (`a56fee9`) passed `lint`, `windows`, and `build-image`.
  The `unit` job failed, as the bullet above describes.
- The `ios` job of the third dispatch passed the Swift tests. The simulator
  run had 124 tests in 21 suites. The macOS run had 104 tests in 21 suites.
- The fourth dispatch (`abe32ec`, run 51933660371) passed every job: `lint`,
  `unit` (with `govulncheck`), `integration`, `build-image`, `windows`, and
  `ios`. It is the first green `integration` run in CI. The `e2e` job did not
  run, because the workflow has `if: false` on it.

## Slices

- 128-1 (built): Go 1.27.3 and Node 24 build toolchain, Alpine 3.24 dev
  image, docs updated.
- 128-2 (built): Go module bumps without breaking changes. `go mod tidy`
  updated the indirect modules.
- 128-3 (built): `go-webauthn/webauthn` to 0.18.2. This slice stands alone.
  The BE/BS flag handling (migration 0042, `adoptLegacyFlags`) and the rule
  that TOTP is mandatory on the passkey path do not change. The one policy
  change is `ExtensionsUnsolicitedOutputPolicy`, with a test.
- 128-4 (built): npm bumps in `web/` and `test/e2e/`. `npm audit` stays clean
  in both.
- 128-5 (built): Electron 43.4.1 to 45.2.1. The 43 line is still supported
  (43.8.6), but it loses support when Electron 46 ships. Electron 46 is in
  alpha. `docs/browser-support.md` now says Chromium 156.
- 128-6 (built 2026-12-26, ships in v0.16.3): the December 2026 refresh. Go
  1.27.5, the Go modules, the npm packages of `web/`, `desktop/`, and
  `test/e2e/`, MediaPipe 1.5, Electron 45.8.2, the WebView2 package, and
  distroless Debian 13. `go-webauthn/x` stays at 0.3.1.

## Versions

| Pin | Where | Before | After | Status |
|---|---|---|---|---|
| Go | `go.mod` | 1.25.12 | 1.27.3 | 128-1, built |
| Go image | `docker/Dockerfile`, `docker/Dockerfile.dev` | `golang:1.25-alpine` | `golang:1.27-alpine` | 128-1, built |
| Node image | `docker/Dockerfile`, `docker/Dockerfile.dev` | `node:20-alpine` | `node:24-alpine` | 128-1, built |
| Node in CI | `.github/workflows/ci.yml` | '20' | '24' | 128-1, built |
| Alpine runtime | `docker/Dockerfile.dev` | 3.20 | 3.24 | 128-1, built |
| `coder/websocket` | `go.mod` | 1.8.13 | 1.8.15 | 128-2, built |
| `jackc/pgx/v5` | `go.mod` | 5.9.2 | 5.12.0 | 128-2, built |
| `golang.org/x/crypto` | `go.mod` | 0.51.0 | 0.58.0 | 128-2, built |
| `jackc/puddle/v2` | `go.mod` | 2.2.2 | 2.2.3 | 128-2, built |
| `golang.org/x/sync` | `go.mod` | 0.21.0 | 0.24.0 | 128-2, built |
| `golang.org/x/sys` | `go.mod` | 0.44.0 | 0.49.0 | 128-2, built |
| `golang.org/x/text` | `go.mod` | 0.39.0 | 0.43.0 | 128-2, built |
| `go-webauthn/webauthn` | `go.mod` | 0.17.3 | 0.18.2 | 128-3, built |
| `go-webauthn/x` | `go.mod` | 0.2.5 | 0.3.1 | 128-3, built |
| `fxamacker/cbor/v2` | `go.mod` | 2.9.2 | 2.9.4 | 128-3, built |
| `@mediapipe/tasks-vision` | `web/package.json` | 1.0.1 | 1.2.0 | 128-4, built |
| `fake-indexeddb` | `web/package.json` | 6.2.5 | 6.2.7 | 128-4, built |
| `@playwright/test` | `test/e2e/package.json` | 1.56.1 | 1.64.1 | 128-4, built |
| `typescript` | `test/e2e/package.json` | 5.6.3 | 7.0.2 | 128-4, built |
| `@types/node` | `test/e2e/package.json` | 22 | ^24.19.2 | 128-4, built |
| Electron | `desktop/package.json` | 43.4.1 | 45.2.1 | 128-5, built |
| Go | `go.mod` | 1.27.3 | 1.27.5 | 128-6, built |
| `coder/websocket` | `go.mod` | 1.8.15 | 1.8.17 | 128-6, built |
| `jackc/pgx/v5` | `go.mod` | 5.12.0 | 5.14.0 | 128-6, built |
| `golang.org/x/crypto` | `go.mod` | 0.58.0 | 0.62.0 | 128-6, built |
| `fxamacker/cbor/v2` | `go.mod` | 2.9.4 | 2.10.0 | 128-6, built |
| `go-viper/mapstructure/v2` | `go.mod` | 2.5.0 | 2.6.0 | 128-6, built |
| `golang-jwt/jwt/v5` | `go.mod` | 5.3.1 | 5.4.0 | 128-6, built |
| `jackc/puddle/v2` | `go.mod` | 2.2.3 | 2.2.4 | 128-6, built |
| `philhofer/fwd` | `go.mod` | 1.2.0 | 1.2.1 | 128-6, built |
| `tinylib/msgp` | `go.mod` | 1.6.4 | 1.6.5 | 128-6, built |
| `golang.org/x/sync` | `go.mod` | 0.24.0 | 0.25.0 | 128-6, built |
| `golang.org/x/sys` | `go.mod` | 0.49.0 | 0.51.0 | 128-6, built |
| `golang.org/x/text` | `go.mod` | 0.43.0 | 0.45.0 | 128-6, built |
| `@mediapipe/tasks-vision` | `web/package.json` | 1.2.0 | 1.5.0 | 128-6, built |
| `hash-wasm` | `web/package.json` | 4.12.0 | 4.13.0 | 128-6, built |
| `fake-indexeddb` | `web/package.json` | 6.2.7 | 6.2.9 | 128-6, built |
| `typescript` | `web/package.json`, `desktop/package.json`, `test/e2e/package.json` | 7.0.2 | 7.1.2 | 128-6, built |
| Electron | `desktop/package.json` | 45.2.1 | 45.8.2 | 128-6, built |
| `@electron/packager` | `desktop/package.json` | 20.3.0 | 20.3.1 | 128-6, built |
| `@playwright/test` | `test/e2e/package.json` | 1.64.1 | 1.66.1 | 128-6, built |
| `@playwright/test` | `.claude/skills/run-chalk/package.json` | ^1.62.1 | ^1.66.1 | 128-6, built |
| `@types/node` | `test/e2e/package.json` | ^24.19.2 | 24.19.5 | 128-6, built |
| `Microsoft.Web.WebView2` | `windows/chalk/chalk.csproj` | 1.0.4370.26 | 1.0.4443.33 | 128-6, built |
| Distroless runtime | `docker/Dockerfile` | `static-debian12:nonroot` | `static-debian13:nonroot` | 128-6, built |

These pins are current and do not change: `descope/virtualwebauthn` 1.0.5,
`google/uuid` 1.6.0, `esbuild` 0.28.2, `qrcode-generator` 2.0.4, and
`go-webauthn/x` 0.3.1 (see 128-6 for the reason).

## Deferred

- Preact 10.29.8 to 11.x. It is a major release that touches every
  component. It gets its own phase after someone reads its migration guide.
  Preact 11 no longer appends `px` to numeric style values. This can break
  the layout without an error, and the test suite has no DOM. The phase needs
  a UI sweep.
- `stasel/WebRTC` 157.0.0 to 159.0.0, for the calls in the native iOS and
  macOS apps. The update needs a call test between two real devices. The iOS
  build is about to go to App Review (128-6).
- `@types/node` 26. It is a major release. It follows a Node major upgrade
  (128-6).
- Node 26 as the build image. Wait until it has several patch releases.
- The `test/e2e` suite. Its specs predate auth v2 (see the 128-4 block). It
  needs a revival.

## Rejected

- Go 1.26.10. It is supported, but it reaches end of life in six months.
- Dependabot. Hand-made slices let chalk verify and record each bump.

## Manual checklist

128-1 leaves no open item in the code. One effect is not an error: the first
`go build` on a machine with `GOTOOLCHAIN=auto` downloads Go 1.27.3. That
download can take some time.

Done on 2026-12-26 by 128-6: `test/integration` passed with `-race` on go1.27.5
against a migrated scratch database with `fixtures/users.sql` loaded. The
DB-backed integration result is now known for this toolchain.

128-3 leaves no open item. The real-browser test is done. The 128-3 block in
the design section records it.

128-4 leaves no open item.

128-5 leaves no open item. The probe found nothing to follow up. The verification of
shaped windows on macOS and Windows from 104-6 does not change. It belongs to
phase 104, not to this phase.

Found while auditing the logs (2026-12-26): an audit of the public workflow
logs found no credential. It found a privacy leak.

- Credentials: the logs hold no private key, token, or password. GitHub masked
  the secrets (875 masked references). The API key id and the issuer id did
  not appear unmasked. 53 runs still had logs. 92 runs were past the retention
  time.
- Leak: the `image` job had `provenance: true`. In a public repository,
  buildx then writes SLSA provenance that holds the full GitHub event
  payload. The payload includes the account email of the pusher, which is not
  public on the GitHub profile. The job printed the payload in the "Metadata"
  group (46 runs). It is also attached to every image that was published to
  GHCR with provenance.
- Fix: a local test showed that buildx writes the payload in `mode=min` and in
  `mode=max`. The only fix is `provenance: false`, which is set in
  `release.yml`. Nothing in chalk uses the attestation. `chalkctl` verifies the
  cosign signature and reads the OCI labels. The SBOM stays.
- Closed: on 2026-12-26 the owner deleted the logs of the 46 runs with the
  GitHub API. None of the 46 logs can be downloaded. A rescan of every run
  log still on GitHub found the email in none of them.
- Open for the owner: the images published to GHCR before `provenance: false`
  still carry the provenance with the email. Deployed servers need the old
  versions for rollback, so the images stay for now. The owner can rebuild or
  delete them later.

128-6 has two open items. The owner decision about the published images is the
second (see the audit note above). The run of the caddy test on a runner without
`-short` is open (see the third dispatch above).

Done on 2026-12-26: the fourth CI dispatch passed `lint`, `unit`,
`integration`, `build-image`, `windows`, and `ios`. This was the check before
the tag v0.16.3.
