#!/bin/bash
# Builds the iPhone app and installs it on the iPhone connected to this Mac, or on the device named (`xcrun devicectl
# list devices` lists them); with `--build-only` it stops before the phone. Needs Xcode with an Apple account signed in,
# XcodeGen, and the checkout's `npm install` for the icon's mark. An app signed by a free account runs for seven days:
# run this again then. The phone stays paired.

set -euo pipefail
cd "$(dirname "$0")"
checkout=$(cd .. && pwd)
# The team of the signing certificate in the keychain, unless one is named.
team=${DEVELOPMENT_TEAM:-$(security find-certificate -c "Apple Development" -p |
	openssl x509 -noout -subject -nameopt multiline | sed -n 's/.*organizationalUnitName *= *//p')}

# The icon: the page's Pi mark (src/web/kit/pi-mark.ts) on a plain square, which iOS rounds.
icon=build/Assets.xcassets/AppIcon.appiconset
mkdir -p "$icon"
mark=$(cd "$checkout" && node --input-type=module -e '
	import { renderToStaticMarkup } from "react-dom/server";
	import { PiMark } from "./src/web/kit/pi-mark.ts";
	process.stdout.write(renderToStaticMarkup(PiMark({ size: 4 })));')
cat >build/icon.svg <<SVG
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
	<rect width="1024" height="1024" fill="#fcfcfc"/>
	<g transform="translate(232 232) scale(140)">$mark</g>
</svg>
SVG
sips -s format png build/icon.svg --out "$icon/icon.png" >/dev/null
cat >"$icon/Contents.json" <<JSON
{ "images": [{ "filename": "icon.png", "idiom": "universal", "platform": "ios", "size": "1024x1024" }],
  "info": { "author": "xcode", "version": 1 } }
JSON

xcodegen generate --quiet
xcodebuild -project PiGui.xcodeproj -scheme PiGui -configuration Release -destination generic/platform=iOS \
	-derivedDataPath build/derived -allowProvisioningUpdates DEVELOPMENT_TEAM="$team" -quiet build
app="$PWD/build/derived/Build/Products/Release-iphoneos/Pi GUI.app"
echo "$app"
[ "${1:-}" = --build-only ] && exit

device=${1:-}
if [ -z "$device" ]; then
	xcrun devicectl list devices --json-output build/devices.json >/dev/null
	device=$(node -p 'JSON.parse(require("fs").readFileSync("build/devices.json")).result.devices.find(
		({ connectionProperties, hardwareProperties }) =>
			hardwareProperties.platform === "iOS" && connectionProperties.tunnelState !== "unavailable")?.identifier ?? ""')
fi
[ -n "$device" ] || { echo "No iPhone is connected. Plug one in, unlock it and trust this Mac." >&2; exit 1; }
xcrun devicectl device install app --device "$device" "$app"
