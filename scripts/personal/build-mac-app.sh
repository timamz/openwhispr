#!/usr/bin/env bash
# Builds this fork as a normal macOS app and installs it to /Applications.
#
#   scripts/personal/build-mac-app.sh            build and install
#   scripts/personal/build-mac-app.sh --no-install   build only
#
# The app is signed with the first Apple Development / Developer ID identity in
# your login keychain, so macOS keeps Microphone and Accessibility permissions
# across rebuilds. Local builds skip Apple's online signing timestamp, which
# only notarized releases need. It never updates itself from upstream releases.
set -euo pipefail

cd "$(dirname "$0")/../.."

install=1
[[ "${1:-}" == "--no-install" ]] && install=0

identity=$(security find-identity -v -p codesigning |
  awk -F'"' '/Developer ID Application|Apple Development/ { print $2; exit }')
if [[ -z "$identity" ]]; then
  echo "No code-signing identity found; building ad-hoc signed." >&2
  echo "macOS will ask for Microphone and Accessibility again after every rebuild." >&2
  identity="-"
fi

arch=$(uname -m)
[[ "$arch" == "x86_64" ]] && arch="x64"

# Outside iCloud Drive: a synced folder (such as ~/Documents) stamps Finder
# metadata onto the app bundle, which codesign rejects.
out="$HOME/Library/Caches/OpenWhispr-personal-build"
rm -rf "$out"

npm run prebuild:mac
npm run build:renderer
npx electron-builder --mac --"$arch" \
  --config electron-builder.personal.json \
  -c.mac.identity="$identity" \
  -c.mac.timestamp=none \
  -c.directories.output="$out" \
  --publish never

app="$out/mac-$arch/OpenWhispr.app"
[[ "$arch" == "x64" ]] && app="$out/mac/OpenWhispr.app"
codesign --verify --deep --strict "$app"
echo "Built $app"

if (( install )); then
  osascript -e 'tell application id "com.timamz.openwhispr.personal" to quit' 2>/dev/null || true
  sleep 2
  rm -rf /Applications/OpenWhispr.app
  ditto "$app" /Applications/OpenWhispr.app
  echo "Installed /Applications/OpenWhispr.app"
fi
