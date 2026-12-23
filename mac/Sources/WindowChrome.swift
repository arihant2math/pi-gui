// The window around the page: where its own controls are, measured for the page (the host bridge's values), and its
// drag from the page's title row.
//
// The page fills the window under a see-through bar, and learns from the values where the window buttons are: the
// titlebar area is the bar's row beside them. In full screen the bar is away (it slides in with the menu bar, over
// the page), so the area has no height and the page lays itself out as in a browser.
//
// Dragging, after Pi Roam's (apps/roam-mac/PiKit/Sources/Window/TitlebarDrag.swift), reduced: WebKit has no CSS
// `app-region`, and in the bar's row macOS gives a click to the web view but moves the window when the pointer then
// moves, wherever the press was, the page's controls included. So the app asks the page what is under the pointer
// as it moves over the row (the bridge's `pointer`). At a point the page answered free, a press starts the window's
// drag and a double click does what a double click on a title bar does; anywhere else in the row the window is not
// movable, so a press and its drag are the page's. macOS decides whether the window moves before the app sees the
// press, which is why the page is asked ahead, on every move. A point not answered yet counts as a control: a click
// is never lost to a drag.

import AppKit

final class WindowChrome {
	private(set) weak var window: NSWindow?
	/// The values changed.
	var changed: () -> Void = {}
	/// Gives the page the pointer in the titlebar area (`nil`: it left), numbered.
	var pointer: (_ ask: Int, _ at: CGPoint?) -> Void = { _, _ in }
	/// Whether a page is there to answer about the pointer; without one the window drags from the bar's row as any.
	var asksPage = false

	/// The titlebar area's place in the bar's row (how far it starts from the left edge and ends before the right
	/// one, and the row's height) and the window buttons, in the page's viewport (the content view's, from its top
	/// left).
	private var bar = Bar()
	/// The point given to the page last with its number, and whether the page answered it free.
	private var asked: CGPoint?
	private var ask = 0
	private var free = false
	private var observers: [Any] = []
	private var monitor: Any?
	private var layout: NSKeyValueObservation?
	/// Reports the pointer's moves over the window while it is not the key one; the monitor sees them first.
	private let trackingOwner = NSResponder()

	isolated deinit {
		observers.forEach(NotificationCenter.default.removeObserver)
		if let monitor { NSEvent.removeMonitor(monitor) }
	}

	private struct Bar: Equatable {
		var left: CGFloat = 0
		var right: CGFloat = 0
		var height: CGFloat = 0
		var buttons = CGRect.zero
	}

	/// The bridge's values: the insets, the titlebar area and the window buttons' rectangle. The area's right inset
	/// stays put while the window resizes, so the page follows a resize without new values.
	var values: [String: Any] {
		func rect(_ rect: CGRect) -> [String: Any] {
			["x": rect.minX, "y": rect.minY, "width": rect.width, "height": rect.height]
		}
		return [
			"insets": ["top": bar.height, "right": 0, "bottom": 0, "left": 0],
			"titlebarArea": rect(area),
			"titlebarAreaInsetRight": bar.right,
			"regions": bar.buttons.isEmpty ? [] : [rect(bar.buttons).merging(["id": "window-controls"]) { $1 }],
		]
	}

	/// The titlebar area: the bar's row beside the window buttons.
	private var area: CGRect {
		let width = window?.contentView?.bounds.width ?? 0
		return CGRect(x: bar.left, y: 0, width: max(0, width - bar.left - bar.right), height: bar.height)
	}

	/// Follows `window` from now on.
	func attach(to window: NSWindow) {
		guard self.window !== window else { return }
		self.window = window
		window.tabbingMode = .disallowed
		let measure: @Sendable (Any) -> Void = { [weak self] _ in MainActor.assumeIsolated { self?.measure() } }
		for name in [
			NSWindow.didResizeNotification, NSWindow.didEnterFullScreenNotification,
			NSWindow.didExitFullScreenNotification,
		] {
			observers.append(NotificationCenter.default.addObserver(forName: name, object: window, queue: .main, using: measure))
		}
		// The bar's height changes without a resize (the toolbar laid out, full screen).
		layout = window.observe(\.contentLayoutRect) { _, _ in measure(()) }
		window.contentView?.addTrackingArea(
			NSTrackingArea(
				rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .activeAlways, .inVisibleRect],
				owner: trackingOwner))
		monitor = NSEvent.addLocalMonitorForEvents(
			matching: [.mouseMoved, .mouseExited, .leftMouseDown, .leftMouseUp, .leftMouseDragged]
		) { @MainActor [weak self] event in self?.handle(event) ?? event }
		self.measure()
	}

	private func measure() {
		guard let window, let content = window.contentView else { return }
		let size = content.bounds.size
		var bar = Bar(height: size.height - window.contentLayoutRect.height)
		// In full screen the buttons are in the sliding bar's own window, not over the page.
		let buttons = [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton]
			.compactMap { window.standardWindowButton($0) }
			.filter { $0.window === window }
		if bar.height > 0, !buttons.isEmpty {
			bar.buttons = buttons.map { content.convert($0.bounds, from: $0) }.reduce(.null) { $0.union($1) }
			if !content.isFlipped { bar.buttons.origin.y = size.height - bar.buttons.maxY }
			// The buttons are at the left in a left-to-right layout, at the right in a right-to-left one. The area
			// keeps as far from them as they stand from the window's edge, so what the page puts first in its row (the
			// screen's title) reads apart from them.
			if bar.buttons.midX < size.width / 2 {
				bar.left = bar.buttons.maxX + bar.buttons.minX
			} else {
				bar.right = 2 * size.width - bar.buttons.minX - bar.buttons.maxX
			}
		}
		guard bar != self.bar else { return }
		self.bar = bar
		changed()
	}

	/// The page's answer about the pointer numbered `ask`.
	func answer(_ ask: Int, free: Bool) {
		guard ask == self.ask, asked != nil else { return }
		self.free = free
		window?.isMovable = free
	}

	/// The app's look at a mouse event before any view gets it: `nil` once it started the window's drag.
	private func handle(_ event: NSEvent) -> NSEvent? {
		guard let window, event.window === window, let content = window.contentView else { return event }
		var point = content.convert(event.locationInWindow, from: nil)
		if !content.isFlipped { point.y = content.bounds.height - point.y }
		// The page's part of the row: not where a press resizes the window, which the window's frame view takes.
		let frame = content.superview
		guard asksPage, event.type != .mouseExited, area.contains(point),
			frame?.hitTest(event.locationInWindow) !== frame
		else {
			if asked != nil { give(nil) }
			window.isMovable = true
			return event
		}
		if point != asked { give(point) }
		window.isMovable = free
		guard event.type == .leftMouseDown, free else { return event }
		if event.clickCount == 2 {
			// As the person set it in System Settings; "Fill" has no public action and zooms.
			switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
			case "Minimize": window.performMiniaturize(nil)
			case "None": break
			default: window.performZoom(nil)
			}
		} else {
			window.performDrag(with: event)
		}
		return nil
	}

	private func give(_ point: CGPoint?) {
		asked = point
		free = false
		ask += 1
		pointer(ask, point)
	}
}
