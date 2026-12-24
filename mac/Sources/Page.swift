// One window's page: the server's page in a web page of its own, and the app's side of the host bridge with it. The
// bridge is Pi Roam's (apps/roam/plugins/host-bridge/spec), as much of it as this app needs: JSON messages, version 1,
// from the page through WebKit's message handler `piHost`, to the page as the event `pi-host` on `window`.
//
//   page → host  hello {appearance}             this document's bridge started
//   host → page  hello {sequence, values}       where the window's controls are, numbered; asks for `ready`
//   page → host  ready {sequence}               those values, or newer ones, are on screen: the window uncovers the page
//   host → page  values {sequence, values}      the values changed
//   page → host  appearance {preference}        the page's light or dark preference changed
//   page → host  route {key}                    where the page is, which the next launch opens
//   host → page  pointer {ask, at}              the pointer in the title row, or `null`: it left
//   page → host  pointer {ask, control}         the control under it, or `null`: the window drags from there
//   host → page  navigate {key}                 the route to show (a pressed notification's)
//   page → host  notify {title, body, key, tag} a notification to show; `key` is the route a press leads to
//   host → page  command {id}                   one of the page's commands to run (a menu item's)
//   page → host  open {url}                     a web address to open in the person's browser
//
// The last three are this app's own, as is `notifications` among the values: whether macOS lets the app show one
// (Notifications.swift). A document that never says `hello` (a picture opened by its address) is shown as it is, a
// moment after it loaded: the page's own `hello` and `ready` come after its load, so the load alone uncovers nothing.

import SwiftUI
import WebKit

@Observable
final class Page {
	let web: WebPage
	/// Whether the page is on screen, as it said itself: until then the window covers it.
	private(set) var isShown = false {
		// Only a page on screen that speaks the bridge says where the window drags; else the bar's row drags it.
		didSet { chrome.asksPage = isShown && answered != nil }
	}
	/// Why the page could not be loaded, while it could not.
	private(set) var failure: String?

	/// The route the next new window starts at: at launch the one a window showed last, later the one the last
	/// window to close showed, or a pressed notification's. A window beside others starts at the page's start.
	static var startRoute = route(UserDefaults.standard.string(forKey: "route"))
	private static let inWindow = NSMapTable<NSWindow, Page>.weakToWeakObjects()
	private static var count = 0

	@ObservationIgnored private let chrome = WindowChrome()
	@ObservationIgnored private let navigation = Navigation()
	@ObservationIgnored private let dialogs = Dialogs()
	@ObservationIgnored private let downloads = Downloads()
	@ObservationIgnored private var follower: Task<Void, Never>?
	/// The server's address, once the page is loaded from it, and the route the page shows, as it said last.
	@ObservationIgnored private var server: URL?
	@ObservationIgnored private var route = "/"
	/// The number of the values given last, and of the `hello` this document was answered with (none: it said none).
	@ObservationIgnored private var sequence = 0
	@ObservationIgnored private var answered: Int?
	/// The route to show once the page is ready.
	@ObservationIgnored private var wanted: String?
	/// Uncovers a loaded document that did not say `ready` in time.
	@ObservationIgnored private var uncover: Task<Void, Never>?

	init() {
		if let start = Self.startRoute { route = start }
		Self.startRoute = nil
		Self.count += 1
		let receiver = Receiver()
		let configuration = WebPage.Configuration()
		configuration.userContentController.add(receiver, contentWorld: .page, name: "piHost")
		web = WebPage(configuration: configuration, navigationDecider: navigation, dialogPresenter: dialogs)
		#if DEBUG
			web.isInspectable = true
		#endif
		receiver.receive = { [weak self] in self?.received($0) }
		navigation.takesDownload = { [weak self] in self.map { $0.downloads.take(from: $0.chrome.window) } ?? false }
		navigation.load = { [weak self] in _ = self?.web.load($0) }
		dialogs.window = { [weak self] in self?.chrome.window }
		chrome.changed = { [weak self] in self?.sendValues(answering: false) }
		chrome.pointer = { [weak self] ask, at in
			self?.send(["kind": "pointer", "ask": ask, "at": at.map { ["x": $0.x, "y": $0.y] } ?? NSNull()])
		}
		follower = Task { [weak self, web] in
			while !Task.isCancelled {
				do {
					for try await event in web.navigations { self?.navigated(event) }
					return
				} catch WebPage.NavigationError.pageClosed {
					return
				} catch {
					self?.failed(error)
				}
			}
		}
	}

	isolated deinit {
		follower?.cancel()
		uncover?.cancel()
		Self.count -= 1
		if Self.count == 0 { Self.startRoute = route }
	}

	/// The page of `window`, if it shows one.
	static func of(_ window: NSWindow) -> Page? {
		inWindow.object(forKey: window)
	}

	/// The page is in `window` now: measures it, and drags it from the page's title row.
	func attach(to window: NSWindow) {
		Self.inWindow.setObject(self, forKey: window)
		chrome.attach(to: window)
	}

	/// Loads the page from the server at `url`, its launch link, at the route it showed last. The link is opened as
	/// a browser opens it: the server's answer signs the web view in and goes on to the route (`to`).
	func open(_ url: URL) async {
		isShown = false
		failure = nil
		guard await Server.takes(url), var launch = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
			failure = "The server didn't answer."
			return
		}
		launch.queryItems = (launch.queryItems ?? []) + [URLQueryItem(name: "to", value: route)]
		server = url
		navigation.server = url
		if let address = launch.url { _ = web.load(URLRequest(url: address)) }
	}

	/// The person's Reload: the page again, where it shows one.
	func reload() {
		guard web.url != nil else { return }
		isShown = false
		failure = nil
		_ = web.reload()
	}

	/// The person's Back (-1) or Forward (1) through the page's history.
	func go(_ step: Int) {
		let history = web.backForwardList
		if let item = step < 0 ? history.backList.last : history.forwardList.first { _ = web.load(item) }
	}

	/// Runs one of the page's commands, as its own key would.
	func run(_ command: String) {
		send(["kind": "command", "id": command])
	}

	/// Has the page show `route`, once it is ready.
	func show(_ route: String) {
		wanted = route
		if isShown { navigate() }
	}

	private func navigate() {
		guard let wanted else { return }
		self.wanted = nil
		send(["kind": "navigate", "key": wanted])
	}

	private func navigated(_ event: WebPage.NavigationEvent) {
		switch event {
		case .committed:
			answered = nil
			uncover?.cancel()
		case .finished:
			uncover = Task { [weak self] in
				try? await Task.sleep(for: .seconds(3))
				if !Task.isCancelled { self?.isShown = true }
			}
		default: break
		}
	}

	/// A load failed. Under a page that shows it is the page's own business (a link the app sent to the browser);
	/// a load another one took the place of, or one that became a download (WebKit's error 102), is none that
	/// failed; the page's process ending is one.
	private func failed(_ error: any Error) {
		var cause = error as NSError
		if case WebPage.NavigationError.failedProvisionalNavigation(let inner) = error { cause = inner as NSError }
		if case WebPage.NavigationError.webContentProcessTerminated = error {
			isShown = false
			failure = "The page stopped."
		} else if !isShown, (cause.domain, cause.code) != (NSURLErrorDomain, NSURLErrorCancelled),
			(cause.domain, cause.code) != ("WebKitErrorDomain", 102)
		{
			failure = cause.localizedDescription
		}
	}

	// MARK: - The bridge

	private func send(_ message: [String: Any]) {
		let message = message.merging(["version": 1]) { $1 }
		Task {
			_ = try? await web.callJavaScript(
				"window.dispatchEvent(new CustomEvent('pi-host', { detail: message }))",
				arguments: ["message": message], contentWorld: .page)
		}
	}

	/// Gives the page the values, numbered: in answer to its `hello`, or as they change once it said one.
	func sendValues(answering: Bool) {
		guard answering || answered != nil else { return }
		sequence += 1
		if answering { answered = sequence }
		let values = chrome.values.merging(["notifications": Notifications.shared.isAllowed]) { $1 }
		send(["kind": answering ? "hello" : "values", "sequence": sequence, "values": values])
	}

	/// A message from the page: taken from the main frame of the server's own page only.
	private func received(_ message: WKScriptMessage) {
		let origin = message.frameInfo.securityOrigin
		guard message.frameInfo.isMainFrame, origin.host == server?.host(), origin.port == server?.port,
			let body = message.body as? [String: Any], body["version"] as? Int == 1
		else { return }
		switch body["kind"] as? String {
		case "hello":
			follow(body["appearance"])
			sendValues(answering: true)
		case "ready":
			guard let answered, let sequence = body["sequence"] as? Int, sequence >= answered else { return }
			failure = nil
			uncover?.cancel()
			isShown = true
			navigate()
		case "appearance":
			follow(body["preference"])
		case "route":
			guard let key = Self.route(body["key"]) else { return }
			route = key
			UserDefaults.standard.set(key, forKey: "route")
		case "pointer":
			if let ask = body["ask"] as? Int { chrome.answer(ask, free: body["control"] is NSNull) }
		case "notify":
			guard let title = body["title"] as? String else { return }
			Notifications.shared.post(
				title: title, body: body["body"] as? String ?? "", route: Self.route(body["key"]),
				tag: body["tag"] as? String)
		case "open":
			// What the page opens by itself (a sign-in's page), since this web view opens no window: a web address
			// only, so the page can start no other program.
			guard let address = body["url"] as? String, let url = URL(string: address),
				["http", "https"].contains(url.scheme?.lowercased() ?? "")
			else { return }
			NSWorkspace.shared.open(url)
		default:
			break
		}
	}

	/// The page's light or dark preference, which every window and its cover follow, also before the next launch's
	/// page says it.
	private func follow(_ preference: Any?) {
		guard let preference = preference as? String, ["system", "light", "dark"].contains(preference) else { return }
		UserDefaults.standard.set(preference, forKey: "appearance")
	}

	/// `key` when it is a route of the page's own: a path on the server, never another site.
	private static func route(_ key: Any?) -> String? {
		guard let key = key as? String, key.hasPrefix("/"), !key.hasPrefix("//"), !key.contains("\\") else {
			return nil
		}
		return key
	}
}

/// Holds the page's messages for WebKit, which keeps its message handlers.
private final class Receiver: NSObject, WKScriptMessageHandler {
	var receive: (WKScriptMessage) -> Void = { _ in }

	func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
		receive(message)
	}
}

/// The page's file inputs: the open panel, on the window as a sheet.
private final class Dialogs: WebPage.DialogPresenting {
	var window: () -> NSWindow? = { nil }

	func handleFileInputPrompt(
		parameters: WKOpenPanelParameters, initiatedBy frame: WebPage.FrameInfo
	) async -> WebPage.FileInputPromptResult {
		let panel = NSOpenPanel()
		panel.canChooseFiles = true
		panel.canChooseDirectories = parameters.allowsDirectories
		panel.allowsMultipleSelection = parameters.allowsMultipleSelection
		let response =
			if let window = window() { await panel.beginSheetModal(for: window) } else { await panel.begin() }
		return response == .OK ? .selected(panel.urls) : .cancel
	}
}

/// Where the page may go: the server's own pages stay in the window, a link anywhere else opens in the person's
/// browser, and a file the page offers is downloaded.
private final class Navigation: WebPage.NavigationDeciding {
	var server: URL?
	/// Whether a download decided now reaches the app (Downloads.swift).
	var takesDownload: () -> Bool = { false }
	var load: (URLRequest) -> Void = { _ in }

	func decidePolicy(
		for action: WebPage.NavigationAction, preferences: inout WebPage.NavigationPreferences
	) async -> WKNavigationActionPolicy {
		guard let url = action.request.url else { return .cancel }
		if action.shouldPerformDownload { return takesDownload() ? .download : .cancel }
		// A frame inside the page is the page's own business.
		if let target = action.target, !target.isMainFrame { return .allow }
		if action.target != nil, isOwn(url) || url.scheme == "about" { return .allow }
		// A link for a new window has no target frame, and SwiftUI's web page opens no window: the server's own
		// loads here, any other the person followed in their browser.
		if isOwn(url) {
			load(action.request)
		} else if action.navigationType == .linkActivated, ["http", "https", "mailto"].contains(url.scheme ?? "") {
			NSWorkspace.shared.open(url)
		}
		return .cancel
	}

	func decidePolicy(for response: WebPage.NavigationResponse) async -> WKNavigationResponsePolicy {
		let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")
		let isFile = !response.canShowMimeType || disposition?.lowercased().hasPrefix("attachment") == true
		guard isFile, let url = response.response.url, isOwn(url) else { return .allow }
		return takesDownload() ? .download : .cancel
	}

	private func isOwn(_ url: URL) -> Bool {
		url.scheme == server?.scheme && url.host() == server?.host() && url.port == server?.port
	}
}
