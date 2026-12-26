#!/usr/bin/env bash
# ios-changed.sh - prints true if a release needs a new iOS upload, else false
#
# Usage: tools/ios-changed.sh <tag>
# Exit codes: 0 with an answer, 2 for a usage error
#
# 136-10: the base is the v* tag before <tag> in version order. The iOS app
# loads its web client from the server, so a release that changes only the
# server or the web client needs no new iOS build.
# A failed command prints true, because an extra upload does no damage.
set -uo pipefail

[ $# -eq 1 ] || { echo "usage: $0 <tag>" >&2; exit 2; }
tag=$1

# answer prints the result on stdout and the reason on stderr.
answer() { echo "ios upload $1: $2" >&2; echo "$1"; exit 0; }

base=$(git tag --list 'v*' --sort=-v:refname | awk -v t="$tag" 'found { print; exit } $0 == t { found = 1 }')
[ -n "$base" ] || answer true "no tag before $tag"

paths=(ios/chalk/ ios/chalkPush/ ios/PushShared/ ios/Shared/ ios/Info.plist ios/chalk.xcodeproj/ tools/ios-release.sh)
git diff --quiet "refs/tags/$base" "$tag" -- "${paths[@]}"
case $? in
  0) answer false "the iOS sources are equal to $base" ;;
  1) answer true "the iOS sources differ from $base" ;;
  *) answer true "git diff failed" ;;
esac
