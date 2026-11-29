# Phase 144 — versioning: one version line, desktop builds only on change

**Status: in progress.** Slice 144-1 is built (2026-11-29). Slices 144-2 and 144-3 are not started.
**Tag:** `#versioning` and `#desktop` → `tools/where.sh -g versioning` (`.github/workflows/release.yml`, `tools/desktop-changed.sh`, this file).

## Problem

Each `v*` tag builds the image, `chalkctl`, and six desktop archives.
`git diff v0.10.2 v0.13.1 -- desktop` is empty, but installed desktop apps got an update offer for each release.
The desktop app and the iOS app load the web client from the server, so only `desktop/` and `ios/` need a client build.
When the client numbers have gaps, equal numbers no longer show that a client fits a server.

## Version rule

One version line, one tag format. A component takes a number only when it ships.

| Component | Ships when | Version |
| --- | --- | --- |
| Server, web client, `chalkctl` | Each release | The tag |
| Desktop | `desktop/` changed since the last desktop build | The tag of that release |
| iOS | The owner uploads a build | `MARKETING_VERSION`, set to the current chalk release |

## Compatibility rule

This part is design only. No code exists for it.

Each server release names the oldest client that it accepts, for each platform.
If the client version is equal to or newer than the minimum, the client is compatible.
A client newer than the server is compatible, because a shell must work with older servers.

- The minimum rises only when the page stops its support for older shells.
- The result is information. It blocks no login and no message.
- A development build or an unreadable version gives "unknown", and no warning.
- `NATIVE_CALL_VERSION` and `CALL_VIEW_VERSION` stay. They select the call engine.

The one source is `web/src/client-min.json`. It ships in the image with the page, so it always matches the server.
The planned values are `0.8.25` for desktop and `0.12.5` for iOS.
A browser has no row, because the server delivers its page.

Both shells already report their version in `chalkDesktop.shell` and `chalkIOS.shell`, so installed clients need no update.

## Mechanism of 144-1

Installed desktop apps read `releases/latest`. The release workflow gives the latest mark only to a release with desktop archives.

- `tools/desktop-changed.sh <tag>` prints `true` or `false`. It compares `desktop/` at the tag with the release that GitHub marks as latest.
- The script fails towards a build. It prints `true` when no latest release exists, when the base has no `SHA256SUMS.desktop`, when the base is the tag itself, or when a command fails.
- A `changes` job runs the script. The `desktop` job is skipped only on an explicit `false`.
- The latest mark needs all desktop jobs successful and `SHA256SUMS.desktop` present. The mark never goes to a tag older than the current latest.
- The `force_desktop` dispatch input builds the archives when `desktop/` is unchanged. Use it after a change to a packaging step or a key, because the script compares only `desktop/`.
- The release text no longer says "one version". It carries a note on the desktop archives.

Cost: the "Latest" label on GitHub can name an older release than the newest server release.
`chalkctl` reads the `:stable` image tag, so servers see no effect.

## Rejected

- `desktop-v*` tags. The installed updaters hard-code `v<version>` in the download URL.
- Independent version numbers. The link from a client to its chalk release is lost.

## Slices

| Slice | Content | State |
| --- | --- | --- |
| 144-1 | Desktop builds only on change, and the latest mark | Built. Not yet run on GitHub |
| 144-2 | `client-min.json`, `client-compat.ts`, a line in the profile panel, and a notice in the app | Not started. The notice edits `App.tsx`, so it waits until the 140-9 work is committed |
| 144-3 | A compatibility table in the release text, the release skill, and the documents | Not started |

## Verified and open items

Verified locally:

- The script against the real repository: `v0.13.1` gives `true` because it is the base. `v0.13.0`, `v0.10.2`, and `HEAD` give `false`. `v0.8.0` gives `true`. An unknown tag gives `true`. Offline gives `true`.
- The latest-mark step, in a shell, for five cases.

Not verified: the workflow on GitHub. It runs first at the next release.

Open:

- The owner confirms the minimums `0.8.25` and `0.12.5` in 144-2. Both are untested against old clients.
- The tag `v0.12.5` carries `MARKETING_VERSION` 1.0 in its project file. A development build of that time reports 1.0 and counts as compatible.
