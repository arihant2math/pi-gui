#!/bin/bash
# Builds `Pi GUI.app` from this checkout into `build`, or into the folder given (an absolute path): the Swift package's
# release build, its Info.plist with this checkout's path (the app runs the server from here), and the icon. Needs the
# checkout's `npm install` for the icon's mark.

set -euo pipefail
cd "$(dirname "$0")"
checkout=$(cd .. && pwd)
app="${1:-build}/Pi GUI.app"

swift build -c release
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$(swift build -c release --show-bin-path)/PiGui" "$app/Contents/MacOS/Pi GUI"

cp Info.plist "$app/Contents/Info.plist"
version=$(node -p 'require(process.argv[1]).version' "$checkout/package.json")
plutil -insert CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"
plutil -insert CFBundleVersion -string "$version" "$app/Contents/Info.plist"
plutil -insert PiGuiCheckout -string "$checkout" "$app/Contents/Info.plist"

# The icon: the page's Pi mark (src/web/kit/pi-mark.ts) on a plain rounded square of the size and corners macOS gives
# app icons (824 of 1024 px, 185 px).
iconset=$(mktemp -d)/AppIcon.iconset
mkdir "$iconset"
mark=$(cd "$checkout" && node --input-type=module -e '
	import { renderToStaticMarkup } from "react-dom/server";
	import { PiMark } from "./src/web/kit/pi-mark.ts";
	process.stdout.write(renderToStaticMarkup(PiMark({ size: 4 })));')
cat >"$iconset/../icon.svg" <<SVG
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
	<rect x="100" y="100" width="824" height="824" rx="185" fill="#fcfcfc"/>
	<g transform="translate(288 288) scale(112)">$mark</g>
</svg>
SVG
for size in 16 32 128 256 512; do
	sips -s format png -z $size $size "$iconset/../icon.svg" --out "$iconset/icon_${size}x${size}.png" >/dev/null
	sips -s format png -z $((size * 2)) $((size * 2)) "$iconset/../icon.svg" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$app/Contents/Resources/AppIcon.icns"
rm -r "$(dirname "$iconset")"

# macOS keeps what the person allowed the app (notifications, the folders its tools read) by its signature. An ad hoc
# one is new with every build, so macOS asks again after each; `CODESIGN_IDENTITY` names an identity of the keychain
# to sign with instead (`security find-identity -v -p codesigning` lists them), which keeps the answers.
codesign --force --sign "${CODESIGN_IDENTITY:--}" "$app"
echo "$app"
