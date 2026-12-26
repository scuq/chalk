#!/usr/bin/env bash
# ios-release.sh - archives the iOS app with App Store signing, checks it, and uploads it
#
# Usage: tools/ios-release.sh <version> <build> <outdir>
# Environment:
#   PROFILE_APP, PROFILE_PUSH    paths of the App Store profiles of at.73c.chalk and at.73c.chalk.chalkPush
#   KEYCHAIN                     optional keychain that holds the Apple Distribution identity
#   UPLOAD=1                     upload to App Store Connect after the checks
#   ASC_KEY, ASC_KEY_ID, ASC_ISSUER_ID
#                                App Store Connect API key (.p8 path), needed only with UPLOAD=1
# Exit codes: 0 done, 1 a step failed, 2 usage error
#
# 136-10: run from ios/. It uses no feature after bash 3.2, so it also runs on the Mac.
set -euo pipefail

[ $# -eq 3 ] || { echo "usage: $0 <version> <build> <outdir>" >&2; exit 2; }
version=$1 build=$2 out=$3
fail() { echo "ios-release: $1" >&2; exit 1; }

[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "version $version is not X.Y.Z"
[[ $build =~ ^[0-9]+$ ]] || fail "build $build is not a number"
[ -f chalk.xcodeproj/project.xcproj ] || fail "run from ios/"
for v in PROFILE_APP PROFILE_PUSH; do
  [ -r "${!v:-}" ] || fail "$v is not a readable file"
done
if [ "${UPLOAD:-}" = 1 ]; then
  for v in ASC_KEY ASC_KEY_ID ASC_ISSUER_ID; do
    [ -n "${!v:-}" ] || fail "$v is not set"
  done
  [ -r "$ASC_KEY" ] || fail "the API key $ASC_KEY is not readable"
fi

team=6X9SR4MVJ7
mkdir -p "$out"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# install copies a profile to where Xcode looks for it, checks its bundle id
# and its kind, and prints its name.
install() {
  local file=$1 want=$2 plist="$work/p.plist" uuid name app kind
  security cms -D -i "$file" > "$plist" || fail "$file is not a provisioning profile"
  uuid=$(/usr/libexec/PlistBuddy -c 'Print :UUID' "$plist")
  name=$(/usr/libexec/PlistBuddy -c 'Print :Name' "$plist")
  app=$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:application-identifier' "$plist")
  [ "$app" = "$team.$want" ] || fail "$file is for $app, not $team.$want"
  # An App Store profile lists no devices and allows no debugger.
  if /usr/libexec/PlistBuddy -c 'Print :ProvisionedDevices' "$plist" > /dev/null 2>&1; then
    fail "$file lists devices, so it is not an App Store profile"
  fi
  kind=$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:get-task-allow' "$plist" 2>/dev/null || echo false)
  [ "$kind" = false ] || fail "$file allows a debugger, so it is not an App Store profile"
  for dir in "$HOME/Library/MobileDevice/Provisioning Profiles" "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"; do
    mkdir -p "$dir"
    cp "$file" "$dir/$uuid.mobileprovision"
  done
  echo "$name"
}
app_profile=$(install "$PROFILE_APP" at.73c.chalk)
push_profile=$(install "$PROFILE_PUSH" at.73c.chalk.chalkPush)
echo "profiles: $app_profile, $push_profile"

sign=(CODE_SIGN_STYLE=Manual "CODE_SIGN_IDENTITY=Apple Distribution" "DEVELOPMENT_TEAM=$team"
      "CHALK_PROFILE_APP=$app_profile" "CHALK_PROFILE_PUSH=$push_profile")
[ -n "${KEYCHAIN:-}" ] && sign+=("OTHER_CODE_SIGN_FLAGS=--keychain $KEYCHAIN")

xcodebuild archive -project chalk.xcodeproj -scheme chalk -configuration Release \
  -destination generic/platform=iOS -archivePath "$out/chalk.xcarchive" -derivedDataPath "$work/dd" \
  MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$build" "${sign[@]}"

# options writes the export options for one destination: export or upload.
options() {
  cat > "$work/$1.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>$1</string>
  <key>teamID</key><string>$team</string>
  <key>signingStyle</key><string>manual</string>
  <key>signingCertificate</key><string>Apple Distribution</string>
  <key>provisioningProfiles</key>
  <dict>
    <key>at.73c.chalk</key><string>$app_profile</string>
    <key>at.73c.chalk.chalkPush</key><string>$push_profile</string>
  </dict>
  <key>manageAppVersionAndBuildNumber</key><false/>
  <key>uploadSymbols</key><true/>
</dict>
</plist>
EOF
}

options export
xcodebuild -exportArchive -archivePath "$out/chalk.xcarchive" -exportPath "$out" -exportOptionsPlist "$work/export.plist"
ipa="$out/chalk.ipa"
[ -f "$ipa" ] || fail "the export wrote no chalk.ipa"

# The checks run on the exported app, which is the one that goes to Apple.
mkdir "$work/ipa"
ditto -x -k "$ipa" "$work/ipa"
appdir="$work/ipa/Payload/chalk.app"
[ -d "$appdir" ] || fail "chalk.ipa holds no Payload/chalk.app"
# check verifies the signature of a bundle and that it allows no debugger.
# With "required", aps-environment must be production; without it, it may be absent.
check() {
  local bundle=$1 need=${2:-} ents="$work/ents.plist" got
  codesign --verify --strict "$bundle" || fail "the signature of $bundle does not verify"
  codesign -d --entitlements - --xml "$bundle" > "$ents" 2>/dev/null || fail "no entitlements in $bundle"
  if [ "$(/usr/libexec/PlistBuddy -c 'Print :get-task-allow' "$ents" 2>/dev/null || true)" = true ]; then
    fail "$bundle allows a debugger"
  fi
  got=$(/usr/libexec/PlistBuddy -c 'Print :aps-environment' "$ents" 2>/dev/null || true)
  if [ "$need" = required ] || [ -n "$got" ]; then
    [ "$got" = production ] || fail "$bundle has aps-environment ${got:-none}, not production"
  fi
  echo "ok: $(basename "$bundle") aps-environment=${got:-none}"
}
check "$appdir" required
check "$appdir/PlugIns/chalkPush.appex"
v=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$appdir/Info.plist")
b=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$appdir/Info.plist")
[ "$v" = "$version" ] && [ "$b" = "$build" ] || fail "chalk.app is $v ($b), not $version ($build)"
echo "ok: chalk $v ($b)"

if [ "${UPLOAD:-}" = 1 ]; then
  options upload
  xcodebuild -exportArchive -archivePath "$out/chalk.xcarchive" -exportPath "$work/upload" \
    -exportOptionsPlist "$work/upload.plist" \
    -authenticationKeyPath "$ASC_KEY" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"
  echo "uploaded chalk $version ($build) to App Store Connect"
else
  echo "UPLOAD is not 1: no upload"
fi
