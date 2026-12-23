// The page's notifications as the system's (the bridge's `notify`): a banner under the app's name, asked for with the
// system's own permission the first time. A press brings the front window forward and has its page show the route the
// notification was for; with no window left, a new one opens there.

import AppKit
import UserNotifications

final class Notifications: NSObject, UNUserNotificationCenterDelegate {
	static let shared = Notifications()
	/// Opens a window: the scene's own way, handed over as the app starts.
	var openWindow: () -> Void = {}

	override init() {
		super.init()
		UNUserNotificationCenter.current().delegate = self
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
			guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return }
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
