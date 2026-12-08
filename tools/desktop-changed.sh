#!/usr/bin/env bash
# desktop-changed.sh - prints true if a release needs new desktop builds, else false
#
# Usage: tools/desktop-changed.sh <tag>
# Exit codes: 0 with an answer, 2 for a usage error
#
# A desktop build is the Electron Linux app, the native macOS app, and the native Windows app.
# The base is the release that GitHub marks as latest. The release workflow
# gives that mark only to a release with desktop archives.
# A failed command prints true, because an extra build does no damage.
set -uo pipefail

[ $# -eq 1 ] || { echo "usage: $0 <tag>" >&2; exit 2; }
tag=$1
repo=${GITHUB_REPOSITORY:-scuq/chalk}

# answer prints the result on stdout and the reason on stderr.
answer() { echo "desktop build $1: $2" >&2; echo "$1"; exit 0; }

info=$(gh api "repos/$repo/releases/latest" \
  --jq '.tag_name, (.assets[].name | select(. == "SHA256SUMS.desktop"))') ||
  answer true "no latest release found"
base=$(head -n 1 <<<"$info")
grep -qx 'SHA256SUMS.desktop' <<<"$info" || answer true "$base has no desktop archives"
[ "$base" != "$tag" ] || answer true "$tag is the latest release"

# 138-9a: The native macOS app is a desktop build too. The project file is not compared,
# because each iOS upload changes it. A change of its settings alone needs force_desktop.
# 151-7: The native Windows app and its package script are compared too.
git diff --quiet "refs/tags/$base" "$tag" -- desktop/ ios/chalkMac/ ios/Shared/ windows/ tools/windows-native-package.sh
case $? in
  0) answer false "desktop/, ios/chalkMac/, ios/Shared/, and windows/ are equal to $base" ;;
  1) answer true "desktop/, ios/chalkMac/, ios/Shared/, or windows/ differs from $base" ;;
  *) answer true "git diff failed" ;;
esac
