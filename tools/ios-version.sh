#!/usr/bin/env bash
# ios-version.sh - sets the version and build number of the iOS app for one upload
#
# Usage: tools/ios-version.sh [version] [project-file]
# Exit codes: 0 done, 1 refused and the file is unchanged, 2 usage error
#
# The default version is the topmost "## vX.Y.Z" heading in CHANGELOG.md.
# The default project file is ios/chalk.xcodeproj/project.xcproj.
# With both arguments the script needs no repository. Use this form on the Mac,
# which holds only the contents of ios/.
#
# A higher version sets MARKETING_VERSION and sets CURRENT_PROJECT_VERSION to 1.
# An equal version keeps MARKETING_VERSION and adds 1 to CURRENT_PROJECT_VERSION.
# The script refuses a lower version, a version that is not X.Y.Z, targets that
# differ, and a setting that is not present exactly once in a target.
#
# The script uses awk and not sed -i, and it uses no feature after bash 3.2,
# because sed -i differs between GNU and BSD and the Mac has bash 3.2.
set -euo pipefail

# The usage error exits with 2, and a refusal exits with 1.
[ $# -le 2 ] || { echo "usage: $0 [version] [project-file]" >&2; exit 2; }

# fail prints a reason on stderr and exits with 1. The caller has not changed the file.
fail() { echo "ios-version: $1" >&2; exit 1; }

# The repository root is necessary only for a default, so two arguments need none.
root=
if [ $# -lt 2 ]; then
  root=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)
fi

if [ $# -ge 1 ]; then
  version=${1#v}
else
  version=$(awk '/^## v[0-9]/ { print substr($2, 2); exit }' "$root/CHANGELOG.md")
fi
file=${2:-$root/ios/chalk.xcodeproj/project.xcproj}

[[ $version =~ ^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$ ]] ||
  fail "\"$version\" is not a version of the form X.Y.Z"
[ -f "$file" ] || fail "no project file at $file"

# The awk program writes to a temporary file, so a refusal leaves the project file unchanged.
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT

# The program selects targets by name. The target chalkMac has the same bundle
# identifier as chalk, and chalkTests never ships, so the script changes neither.
# It reads the whole file first and prints only if every check passes.
awk -v want="$version" '
  function die(msg) { print "ios-version: " msg > "/dev/stderr"; failed = 1; exit 1 }
  function field(line, parts) { split(line, parts, "\""); return parts[4] }
  # compare returns -1, 0, or 1 for the numeric order of two X.Y.Z versions.
  function compare(a, b,   x, y, i) {
    split(a, x, "."); split(b, y, ".")
    for (i = 1; i <= 3; i++) if (x[i] + 0 != y[i] + 0) return x[i] + 0 < y[i] + 0 ? -1 : 1
    return 0
  }
  { line[NR] = $0 }
  /^      "name": / { target = field($0); if (target != "chalk" && target != "chalkPush") target = "" }
  target != "" && /^ *"MARKETING_VERSION": "/ { count[target, "v"]++; value[target, "v"] = field($0); at[NR] = "v" }
  target != "" && /^ *"CURRENT_PROJECT_VERSION": "/ { count[target, "b"]++; value[target, "b"] = field($0); at[NR] = "b" }
  END {
    if (failed) exit 1
    n = split("chalk chalkPush", targets, " ")
    for (i = 1; i <= n; i++)
      if (count[targets[i], "v"] != 1 || count[targets[i], "b"] != 1)
        die("the target " targets[i] " must have MARKETING_VERSION and CURRENT_PROJECT_VERSION exactly once")
    old = value["chalk", "v"]; build = value["chalk", "b"]
    if (old != value["chalkPush", "v"]) die("MARKETING_VERSION differs between chalk and chalkPush")
    if (build != value["chalkPush", "b"]) die("CURRENT_PROJECT_VERSION differs between chalk and chalkPush")
    if (old !~ /^[0-9]+\.[0-9]+\.[0-9]+$/) die("the project version " old " is not of the form X.Y.Z")
    if (build !~ /^[0-9]+$/) die("the build number " build " is not a number")
    order = compare(want, old)
    if (order < 0) die(want " is lower than the project version " old)
    next_build = order > 0 ? 1 : build + 1
    for (i = 1; i <= NR; i++) {
      if (at[i] == "v") sub(/": "[^"]*"/, "\": \"" want "\"", line[i])
      if (at[i] == "b") sub(/": "[^"]*"/, "\": \"" next_build "\"", line[i])
      print line[i]
    }
    print "ios: " old " (" build ") -> " want " (" next_build ")" > "/dev/stderr"
  }
' "$file" > "$tmp"

# cat into the file keeps the mode and the owner of the project file.
cat "$tmp" > "$file"
