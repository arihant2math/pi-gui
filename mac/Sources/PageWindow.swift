// A window: the page filling all of it under the see-through bar, whose window buttons float over the page (the page
// learns where: WindowChrome.swift). Until the page says it is on screen, a cover in the page's own background colour
// hides the web view, so nothing flashes; it says what the window waits for only when that takes long, and why a
// start failed.

import SwiftUI
import WebKit

struct PageWindow: View {
	@Environment(Server.self) private var server
	/// Made once for the window, in its task: a value made in `init` would be made again with each new `PageWindow`.
	@State private var page: Page?
	/// The page's light or dark preference, as it said last: the window and its cover follow it.
	@AppStorage("appearance") private var appearance = "system"

	var body: some View {
		ZStack {
			if let page {
				WebView(page.web)
					// The page owns its history and its layout: no swipe through the one, no pinch on the other.
					.webViewBackForwardNavigationGestures(.disabled)
					.webViewMagnificationGestures(.disabled)
					// Before the page's first paint the window's own background shows, not WebKit's white.
					.webViewContentBackground(.hidden)
					.accessibilityHidden(cover != nil)
					.background(WindowFinder { page.attach(to: $0) })
					.focusedSceneValue(\.page, page)
			}
			if let cover { cover }
		}
		.background(Color.canvas)
		.ignoresSafeArea()
		// The smallest size below the bar's row, as Pi Roam's: the window's is that row taller.
		.frame(minWidth: 480, minHeight: 360)
		// An empty bar: it gives the row its height, where the window buttons sit as in any toolbar window.
		.toolbar { ToolbarSpacer(.flexible) }
		.toolbar(removing: .title)
		.toolbarBackgroundVisibility(.hidden, for: .windowToolbar)
		.windowToolbarFullScreenVisibility(.onHover)
		.navigationTitle(page.map(\.web.title).flatMap { $0.isEmpty ? nil : $0 } ?? "Pi")
		.preferredColorScheme(appearance == "light" ? .light : appearance == "dark" ? .dark : nil)
		.task(id: server.state) {
			let page = self.page ?? Page()
			self.page = page
			if case .running(let url) = server.state { await page.open(url) }
		}
	}

	/// What covers the page now, if anything.
	private var cover: Cover? {
		let start = { Task { await server.start() } }
		let state = server.state
		switch state {
		case .starting:
			return Cover(title: "Starting…")
		case .failed:
			return Cover(title: "Couldn't start Pi.", detail: server.lastLines, action: "Try again") { _ = start() }
		case .stopped:
			return Cover(title: "Pi stopped.", detail: server.lastLines, action: "Start again") { _ = start() }
		case .running:
			guard let page else { return Cover(title: "Starting…") }
			if let failure = page.failure {
				// The server may be another copy of the app's that is gone by now: found or started anew, the
				// window's task loads the page; still there, the page is asked for again.
				return Cover(title: "Couldn't load the page.", detail: [failure], action: "Try again") {
					Task {
						await server.start()
						if case .running(let url) = server.state, server.state == state { await page.open(url) }
					}
				}
			}
			return page.isShown ? nil : Cover(title: "Starting…")
		}
	}
}

/// The cover over the page: its words, why (the server's last lines), and what to do about it. Words with nothing to
/// do about them show only once they took a second.
private struct Cover: View {
	var title: String
	var detail: [String] = []
	var action: String?
	var run: () -> Void = {}
	@State private var isSlow = false

	var body: some View {
		VStack(spacing: 12) {
			if action != nil || isSlow {
				Text(title)
				if !detail.isEmpty {
					Text(detail.joined(separator: "\n"))
						.font(.callout.monospaced())
						.foregroundStyle(.secondary)
						.textSelection(.enabled)
				}
				if let action { Button(action, action: run) }
			}
		}
		.frame(maxWidth: 560)
		.padding()
		.frame(maxWidth: .infinity, maxHeight: .infinity)
		.background(Color.canvas)
		.task {
			try? await Task.sleep(for: .seconds(1))
			isSlow = true
		}
	}
}

extension Color {
	/// The page's background colour, light and dark.
	static let canvas = Color(
		nsColor: NSColor(name: nil) { appearance in
			appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
				? NSColor(srgbRed: 0x1b / 255, green: 0x1b / 255, blue: 0x1b / 255, alpha: 1)
				: NSColor(srgbRed: 0xfc / 255, green: 0xfc / 255, blue: 0xfc / 255, alpha: 1)
		})
}

/// Hands over the window a view is in.
private struct WindowFinder: NSViewRepresentable {
	let found: (NSWindow) -> Void

	func makeNSView(context: Context) -> NSView { Finder(found: found) }

	func updateNSView(_ view: NSView, context: Context) {}

	private final class Finder: NSView {
		let found: (NSWindow) -> Void

		init(found: @escaping (NSWindow) -> Void) {
			self.found = found
			super.init(frame: .zero)
		}

		required init?(coder: NSCoder) { nil }

		override func viewDidMoveToWindow() {
			if let window { found(window) }
		}

		override func hitTest(_ point: NSPoint) -> NSView? { nil }
	}
}
