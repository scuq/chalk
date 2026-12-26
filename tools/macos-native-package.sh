#!/usr/bin/env bash
# macos-native-package.sh - checks the native macOS app and zips it under the names of the Electron macOS archives
#
# Usage: tools/macos-native-package.sh <version> <chalkMac.app> <out-dir>
# Exit codes: 0 when both archives exist, 1 when a check fails, 2 for a usage error
#
# The script stops with exit code 1 if one of these checks fails:
# - The version is not X.Y.Z, or the app directory does not exist.
# - Contents/MacOS/chalk is not executable.
# - The executable has no arm64 slice or no x86_64 slice.
# - CFBundleShortVersionString is not the version.
# - codesign --verify --deep --strict fails.
#
# 138-9b: With NOTARIZED=1 the script also stops in three more cases:
# - The app has no valid stapled ticket.
# - Gatekeeper does not accept the app.
# - The app has the get-task-allow entitlement.
# The release job sets NOTARIZED=1 when it signs the app.
#
# 138-9a: The app is universal, so both archives hold the same chalk.app.
# The Electron updater unpacks the archive with ditto and needs chalk.app/Contents/MacOS/chalk.
set -euo pipefail

[ $# -eq 3 ] || { echo "usage: $0 <version> <chalkMac.app> <out-dir>" >&2; exit 2; }
version=$1 app=$2 out=$3

fail() { echo "macos-native-package: $1" >&2; exit 1; }

[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "version $version is not X.Y.Z"
[ -d "$app" ] || fail "$app does not exist"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
bundle="$work/chalk.app"
ditto "$app" "$bundle"

exe="$bundle/Contents/MacOS/chalk"
[ -x "$exe" ] || fail "the bundle has no executable Contents/MacOS/chalk"
archs=$(lipo -archs "$exe")
for arch in arm64 x86_64; do
  [[ " $archs " == *" $arch "* ]] || fail "the executable has no $arch slice (it has: $archs)"
done
shown=$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$bundle/Contents/Info.plist")
[ "$shown" = "$version" ] || fail "the bundle has version $shown, not $version"
# The rename of the bundle directory does not change its contents, so the seal stays valid.
codesign --verify --deep --strict "$bundle" || fail "the code signature of the bundle is not valid"
if [ "${NOTARIZED:-}" = 1 ]; then
  xcrun stapler validate "$bundle" >/dev/null || fail "the bundle has no valid stapled ticket"
  spctl --assess --type execute "$bundle" || fail "Gatekeeper does not accept the bundle"
  ! grep -q get-task-allow <<<"$(codesign -d --entitlements - --xml "$bundle" 2>/dev/null)" ||
    fail "the bundle has the get-task-allow entitlement"
fi

mkdir -p "$out"
for arch in arm64 x64; do
  ditto -c -k --keepParent "$bundle" "$out/chalk-desktop-$version-macos-$arch.zip"
done
ls -l "$out"
