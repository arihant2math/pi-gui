// swift-tools-version: 6.2
// The macOS app of pi-gui: a small native shell that starts pi-gui's server and shows its page in a window.
// `build-app.sh` builds it and makes `build/Pi GUI.app` of it.

import PackageDescription

let package = Package(
	name: "PiGui",
	platforms: [.macOS("26.2")],
	targets: [
		.executableTarget(
			name: "PiGui",
			path: "Sources",
			// Everything here is the window's, so the main actor's unless it says otherwise.
			swiftSettings: [.defaultIsolation(MainActor.self)]
		)
	]
)
