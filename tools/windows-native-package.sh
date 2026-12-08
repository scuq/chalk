#!/usr/bin/env bash
# windows-native-package.sh - checks the native Windows app and zips it under the names of the Electron Windows archives
#
# Usage: tools/windows-native-package.sh <version> <publish-dir> <out-dir>
# Exit codes: 0 when both archives exist, 1 when a check fails, 2 for a usage error
#
# The script needs pwsh (PowerShell 7, which writes zip entries with forward slashes) and od.
# The script stops with exit code 1 if one of these checks fails, for x64 and for arm64:
# - The version is not X.Y.Z, or pwsh is not installed.
# - <publish-dir>/win-<arch>/chalk.exe does not exist.
# - The PE machine field of chalk.exe is not 8664 for x64 or aa64 for arm64.
#   The script reads the field from the PE header, at the offset in the 4 bytes at 0x3C.
# - The folder holds a file other than chalk.exe and chalk-codesign.cer.
# - FileVersion of chalk.exe is not <version>.0.
#
# With SIGNED=true the script also stops in two more cases:
# - Get-AuthenticodeSignature does not report Valid for chalk.exe.
# - The folder has no chalk-codesign.cer.
# The release job sets SIGNED=true when it signs the app.
#
# The script zips the folder flat, so chalk.exe is at the top of the zip.
# The Electron updater needs this: it checks chalk.exe after it unpacks the zip,
# and it hoists only a single top folder.
set -euo pipefail

[ $# -eq 3 ] || { echo "usage: $0 <version> <publish-dir> <out-dir>" >&2; exit 2; }
version=$1 publish=$2 out=$3

fail() { echo "windows-native-package: $1" >&2; exit 1; }

[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "version $version is not X.Y.Z"
command -v pwsh >/dev/null || fail "pwsh is not installed"

machine() {
  local exe=$1 pe
  pe=$(od -An -tu4 -j60 -N4 "$exe" | tr -d ' ')
  od -An -tx2 -j$((pe + 4)) -N2 "$exe" | tr -d ' '
}

mkdir -p "$out"
for arch in x64 arm64; do
  dir="$publish/win-$arch"
  exe="$dir/chalk.exe"
  [ -f "$exe" ] || fail "$exe does not exist"
  case "$arch" in
    x64) want=8664 ;;
    arm64) want=aa64 ;;
  esac
  got=$(machine "$exe")
  [ "$got" = "$want" ] || fail "$exe has PE machine $got, not $want ($arch)"
  for f in "$dir"/*; do
    case "$(basename "$f")" in
      chalk.exe | chalk-codesign.cer) ;;
      *) fail "$dir holds $(basename "$f"); a single-file publish holds only chalk.exe" ;;
    esac
  done
  file_version=$(pwsh -NoProfile -Command "(Get-Item -LiteralPath '$exe').VersionInfo.FileVersion")
  [ "$file_version" = "$version.0" ] || fail "$exe has FileVersion $file_version, not $version.0"
  if [ "${SIGNED:-}" = true ]; then
    status=$(pwsh -NoProfile -Command "(Get-AuthenticodeSignature -LiteralPath '$exe').Status")
    [ "$status" = Valid ] || fail "$exe signature status is $status"
    [ -f "$dir/chalk-codesign.cer" ] || fail "$dir has no chalk-codesign.cer"
  fi
  zip="$out/chalk-desktop-$version-windows-$arch.zip"
  rm -f "$zip"
  pwsh -NoProfile -Command "\$ErrorActionPreference = 'Stop'; Compress-Archive -Path '$dir/*' -DestinationPath '$zip'"
  [ -f "$zip" ] || fail "$zip was not written"
done
ls -l "$out"
