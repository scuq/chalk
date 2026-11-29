#!/usr/bin/env bash
# desktop-changed.sh - prints true if a release needs new desktop archives, else false
#
# Usage: tools/desktop-changed.sh <tag>
# Exit codes: 0 with an answer, 2 for a usage error
#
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

git diff --quiet "refs/tags/$base" "$tag" -- desktop/
case $? in
  0) answer false "desktop/ is equal to $base" ;;
  1) answer true "desktop/ differs from $base" ;;
  *) answer true "git diff failed" ;;
esac
