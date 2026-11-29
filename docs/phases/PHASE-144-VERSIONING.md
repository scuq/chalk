# Phase 144 — versioning: one version line, desktop builds only on change

**Status: in progress.** Slices 144-1 and 144-4 are built (2026-11-29). Slices 144-2 and 144-3 are not started.
**Tag:** `#versioning` and `#desktop` → `tools/where.sh -g versioning` (`.github/workflows/release.yml`, `tools/desktop-changed.sh`, `tools/ios-version.sh`, `tools/ios_version_test.go`, this file).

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
| macOS (native app, phase 138, planned) | With the desktop build | The tag of that release |

A client that did not change keeps its number.
When the client ships again, it takes the current release number and skips the numbers between.
Desktop gets this from the tag stamp. iOS gets it from `tools/ios-version.sh`.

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

For the native macOS app of phase 138, the version and release parts are planned, and no code exists for them.
It ships with the desktop build, and its version is the tag.
Slice 138-9 extends `tools/desktop-changed.sh` to compare `ios/chalkMac/` and `ios/Shared/` also.
Slice 138-9 does not compare the project file, because each iOS upload changes it.
`client-min.json` gets a planned `chalk-macos` row.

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

## Mechanism of 144-4

The script `tools/ios-version.sh [version] [project-file]` prepares one iOS upload.

- The default version is the topmost `## vX.Y.Z` heading in `CHANGELOG.md`. The default file is `ios/chalk.xcodeproj/project.xcproj`.
- A higher version sets `MARKETING_VERSION` and sets `CURRENT_PROJECT_VERSION` to 1. An equal version keeps `MARKETING_VERSION` and adds 1 to `CURRENT_PROJECT_VERSION`.
- The script changes only the targets `chalk` and `chalkPush`. It selects them by name, because `chalkMac` has the same bundle identifier as `chalk`.
- The script exits with 1 and leaves the file unchanged if the version is lower or not `X.Y.Z`. It does the same if the two targets differ, or if a setting is not present exactly once in a target.
- The script uses `awk` and bash 3.2, and not `sed -i`, so it runs on the Mac.

The Mac holds only the contents of `ios/`, and its project file can differ from the repository.
Run the script on each copy. Give both arguments on the Mac. The hostname `mac.cyberdyne.example` is a placeholder:

```bash
tools/ios-version.sh
ssh mac.cyberdyne.example 'bash -s 0.13.1 ~/chalk/chalk.xcodeproj/project.xcproj' < tools/ios-version.sh
```

The decision of phase 136 stays. The version is in the project file, and no script stamps it at archive time.
Slice 144-4 changed no version in the project file.
The owner runs the script before the next upload.

## Rejected

- `desktop-v*` tags. The installed updaters hard-code `v<version>` in the download URL.
- Independent version numbers. The link from a client to its chalk release is lost.

## Slices

| Slice | Content | State |
| --- | --- | --- |
| 144-1 | Desktop builds only on change, and the latest mark | Built. Not yet run on GitHub |
| 144-4 | `tools/ios-version.sh` and its Go test: an iOS upload takes the current release number | Built 2026-11-29 |
| 144-2 | `client-min.json`, `client-compat.ts`, a line in the profile panel, and a notice in the app | Not started. The notice edits `App.tsx`, so it waits until the 140-9 work is committed |
| 144-3 | A compatibility table in the release text, the release skill, and the documents | Not started |

## Verified and open items

Verified locally:

- The script against the real repository: `v0.13.1` gives `true` because it is the base. `v0.13.0`, `v0.10.2`, and `HEAD` give `false`. `v0.8.0` gives `true`. An unknown tag gives `true`. Offline gives `true`.
- The latest-mark step, in a shell, for five cases.

Verified for 144-4:

- The Go test `tools/ios_version_test.go` (`go test ./tools`). It covers a jump, an equal version, a lower version, a malformed version, targets that differ, a missing setting, and the default version.
- The script ran on the Mac with bash 3.2.57, on a temporary copy of the project file (2026-11-29). It set 0.13.1 in both targets, and it refused a lower version.

Not verified: the workflow on GitHub. It runs first at the next release.

Open:

- The owner confirms the minimums `0.8.25` and `0.12.5` in 144-2. Both are untested against old clients.
- The tag `v0.12.5` carries `MARKETING_VERSION` 1.0 in its project file. A development build of that time reports 1.0 and counts as compatible.
