#!/usr/bin/env bash
# macos-notarize.sh - notarizes a Developer ID signed macOS app and staples the ticket to it
#
# Usage: tools/macos-notarize.sh <app>
# Environment: NOTARY_KEY (path of the App Store Connect API key .p8),
#              NOTARY_KEY_ID, NOTARY_ISSUER_ID
# Exit codes: 0 when the app carries a valid ticket, 1 when a step fails, 2 for a usage error
#
# 138-9b: notarytool waits for the answer of Apple. On a refusal the script prints the log of Apple.
# If the active developer directory is the Command Line Tools, set
# DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer. xcodebuild, notarytool, and stapler need it.
set -euo pipefail

[ $# -eq 1 ] || { echo "usage: $0 <app>" >&2; exit 2; }
app=$1
fail() { echo "macos-notarize: $1" >&2; exit 1; }
[ -d "$app" ] || fail "$app does not exist"
for v in NOTARY_KEY NOTARY_KEY_ID NOTARY_ISSUER_ID; do
  [ -n "${!v:-}" ] || fail "$v is not set"
done
[ -r "$NOTARY_KEY" ] || fail "the API key $NOTARY_KEY does not exist or is not readable"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
ditto -c -k --keepParent "$app" "$work/submit.zip"

# The script reads the status from the JSON, so a nonzero exit status of notarytool does not stop it.
auth=(--key "$NOTARY_KEY" --key-id "$NOTARY_KEY_ID" --issuer "$NOTARY_ISSUER_ID")
xcrun notarytool submit "$work/submit.zip" "${auth[@]}" --wait --timeout 45m --output-format json > "$work/result.json" ||
  true
id=$(plutil -extract id raw "$work/result.json" 2>/dev/null || true)
status=$(plutil -extract status raw "$work/result.json" 2>/dev/null || true)
echo "notarization $id: $status"
if [ "$status" != "Accepted" ]; then
  [ -n "$id" ] && xcrun notarytool log "$id" "${auth[@]}" >&2 || true
  fail "Apple did not accept the app (status: ${status:-unknown})"
fi

xcrun stapler staple "$app"
xcrun stapler validate "$app"
