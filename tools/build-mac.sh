#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p 'require("./package.json").version')
electron=$(node -p 'require("./package.json").devDependencies.electron')
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p dist/mac
for arch in arm64 x64; do
  archive="electron-v${electron}-darwin-${arch}.zip"
  base="https://github.com/electron/electron/releases/download/v${electron}"
  curl --fail --location --retry 3 --max-time 120 "$base/$archive" -o "$work/$archive"
  curl --fail --location --retry 3 --max-time 30 "$base/SHASUMS256.txt" -o "$work/SHASUMS256.txt"
  (cd "$work" && awk -v name="$archive" '{file=$2;sub(/^\*/,"",file);sub(/\r$/,"",file);if(file==name)print $1 "  " name}' SHASUMS256.txt | shasum -a 256 -c -)
  mkdir "$work/$arch"
  ditto -x -k "$work/$archive" "$work/$arch"
  bundle="$work/$arch/Antigravity Star Suite.app"
  mv "$work/$arch/Electron.app" "$bundle"
  app="$bundle/Contents/Resources/app"
  mkdir -p "$app"
  for project in Antigravity-Cat-Widget Antigravity-Dream-Skin; do
    mkdir -p "$app/$project"
    node tools/copy-runtime-project.cjs "$project" "$app/$project"
  done
  cp -R shared "$app/"
  cp LICENSE NOTICE.md "$app/"
  node -e 'const fs=require("fs");fs.writeFileSync(process.argv[1],JSON.stringify({name:"antigravity-star-suite",version:process.argv[2],main:"Antigravity-Cat-Widget/src/main/index.cjs"}));' "$app/package.json" "$version"
  plist="$bundle/Contents/Info.plist"
  /usr/libexec/PlistBuddy -c 'Set :CFBundleName Antigravity Star Suite' "$plist"
  /usr/libexec/PlistBuddy -c 'Set :CFBundleDisplayName Antigravity Star Suite' "$plist" || /usr/libexec/PlistBuddy -c 'Add :CFBundleDisplayName string Antigravity Star Suite' "$plist"
  /usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier io.github.monokumakuki.starsuite' "$plist"
  codesign --force --deep --sign - "$bundle"
  codesign --verify --deep --strict "$bundle"
  if [[ "$(uname -m):$arch" == arm64:arm64 || "$(uname -m):$arch" == x86_64:x64 ]]; then
    "$bundle/Contents/MacOS/Electron" "--data-dir=$work/smoke" --background >"$work/smoke.log" 2>&1 &
    pid=$!
    sleep 7
    if ! kill -0 "$pid" 2>/dev/null; then cat "$work/smoke.log"; exit 1; fi
    # This isolated smoke process has no user profile to save.
    kill -KILL "$pid"
    wait "$pid" || true
  fi
  ditto -c -k --keepParent "$bundle" "dist/mac/StarSuite-${version}-macOS-${arch}.zip"
done
(cd dist/mac && shasum -a 256 ./*.zip > SHA256SUMS-macOS.txt)
