// The page's notifications as the system's (the bridge's `notify`): a banner under the app's name, asked for with the
// system's own permission the first time. A press brings the front window forward and has its page show the route the
// notification was for; with no window left, a new one opens there. Once the person turned the app's notifications off
// none shows, and the pages are told (the bridge's values), so they say it themselves instead.

import AppKit
import UserNotifications

final class Notifications: NSObject, UNUserNotificationCenterDelegate {
	static let shared = Notifications()
	/// Opens a window: the scene's own way, handed over as the app starts.
	var openWindow: () -> Void = {}
	/// Whether macOS lets the app show a notification: all but the person's refusal, since the first one asks them.
	private(set) var isAllowed = true

	override init() {
		super.init()
		UNUserNotificationCenter.current().delegate = self
		// The person allows and refuses in System Settings, away from the app.
		NotificationCenter.default.addObserver(
			forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main
		) { [weak self] _ in MainActor.assumeIsolated { self?.refresh() } }
		refresh()
	}

	/// Asks macOS whether the app may notify.
	private func refresh() {
		Task { heard(await UNUserNotificationCenter.current().notificationSettings().authorizationStatus != .denied) }
	}

	/// macOS's answer: every page is given it when it changed.
	private func heard(_ allowed: Bool) {
		guard allowed != isAllowed else { return }
		isAllowed = allowed
		for window in NSApp.windows { Page.of(window)?.sendValues(answering: false) }
	}

	/// Shows a notification; `route` is where a press leads, and one with the `tag` of an earlier one replaces it.
	func post(title: String, body: String, route: String?, tag: String?) {
		let content = UNMutableNotificationContent()
		content.title = title
		content.body = body
		content.sound = .default
		if let route { content.userInfo = ["route": route] }
		let request = UNNotificationRequest(identifier: tag ?? UUID().uuidString, content: content, trigger: nil)
		Task {
			let center = UNUserNotificationCenter.current()
			// Refused, just now or since the pages last heard.
			guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return heard(false) }
			try? await center.add(request)
		}
	}

	/// The page asks only while its window is out of sight, so a notification shows also while the app is in front.
	nonisolated func userNotificationCenter(
		_ center: UNUserNotificationCenter, willPresent notification: UNNotification
	) async -> UNNotificationPresentationOptions {
		[.banner, .list, .sound]
	}

	nonisolated func userNotificationCenter(
		_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
	) async {
		let route = response.notification.request.content.userInfo["route"] as? String
		await MainActor.run {
			NSApp.activate()
			if let window = NSApp.orderedWindows.first(where: { Page.of($0) != nil }) {
				window.deminiaturize(nil)
				window.makeKeyAndOrderFront(nil)
				if let route { Page.of(window)?.show(route) }
			} else {
				// No page yet: the window that opens, or the one the launch is opening, starts there.
				Page.startRoute = route ?? Page.startRoute
				if NSApp.orderedWindows.isEmpty { openWindow() }
			}
		}
	}
}
