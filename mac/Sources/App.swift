// The app: windows that each show the page of the one server the app runs (Server.swift), and the menu commands for
// the window in front. Closing the last window leaves the app in the Dock; quitting stops the server.

import SwiftUI

@main
struct PiGuiApp: App {
	@State private var server = Server()
	@Environment(\.openWindow) private var openWindow

	init() {
		// Any tabs are the page's own, and a tab bar would grow the bar the page's title row is measured from.
		NSWindow.allowsAutomaticWindowTabbing = false
	}

	var body: some Scene {
		WindowGroup(id: "page") {
			PageWindow().environment(server)
		}
		.defaultSize(width: 1100, height: 720)
		.windowToolbarStyle(.unified)
		.commands { PageCommands() }
		// A pressed notification with no window left opens one.
		.onChange(of: true, initial: true) { Notifications.shared.openWindow = { openWindow(id: "page") } }
	}
}

/// The commands for the window in front. The page takes its own keys; a key the menu bar has never reaches it, so
/// Settings and the text size, which are the page's, are passed on to it.
private struct PageCommands: Commands {
	@FocusedValue(\.page) private var page

	var body: some Commands {
		CommandGroup(replacing: .appSettings) {
			Button("Settings…") { page?.run("open-settings") }.keyboardShortcut(",")
		}
		CommandGroup(before: .toolbar) {
			Button("Reload") { page?.reload() }.keyboardShortcut("r")
			Divider()
			Button("Actual Text Size") { page?.run("text-reset") }.keyboardShortcut("0")
			Button("Bigger Text") { page?.run("text-bigger") }.keyboardShortcut("+")
			Button("Smaller Text") { page?.run("text-smaller") }.keyboardShortcut("-")
			Divider()
		}
		CommandMenu("History") {
			Button("Back") { page?.go(-1) }.keyboardShortcut("[")
			Button("Forward") { page?.go(1) }.keyboardShortcut("]")
		}
		CommandGroup(replacing: .help) {}
	}
}

extension FocusedValues {
	/// The page of the window in front.
	@Entry var page: Page?
}
