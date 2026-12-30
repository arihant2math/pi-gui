// The Mac's page in a web view. It is loaded by the server's launch link, as a browser loads it, and stays through a
// drop: the page finds its server again by itself. A server started anew has a new link, which is loaded then, at the
// place the page was.

import SwiftUI
import WebKit

struct PageView: UIViewRepresentable {
	/// The server's launch link while there is a way to it.
	let launch: URL?
	/// The page is there, or there again.
	let loaded: () -> Void
	/// The page's background has this colour now.
	let colored: (Color) -> Void

	func makeCoordinator() -> Pilot { Pilot() }

	func makeUIView(context: Context) -> WKWebView {
		let web = WKWebView()
		web.navigationDelegate = context.coordinator
		web.uiDelegate = context.coordinator
		web.allowsBackForwardNavigationGestures = true
		// The page keeps clear of the screen's edges itself, and scrolls inside.
		web.scrollView.contentInsetAdjustmentBehavior = .never
		web.scrollView.bounces = false
		context.coordinator.follow(web)
		#if DEBUG
			web.isInspectable = true
		#endif
		return web
	}

	func updateUIView(_ web: WKWebView, context: Context) {
		context.coordinator.loaded = loaded
		context.coordinator.colored = colored
		context.coordinator.open(launch, in: web)
	}
}

final class Pilot: NSObject, WKNavigationDelegate, WKUIDelegate {
	var loaded: () -> Void = {}
	var colored: (Color) -> Void = { _ in }
	private var launch: URL?
	/// Whether the page of `launch` is there.
	private var isLoaded = false
	/// Whether there is a way to the server now.
	private var isOpen = false
	private var color: NSKeyValueObservation?

	/// Tells the page's colour as it changes.
	func follow(_ web: WKWebView) {
		color = web.observe(\.underPageBackgroundColor) { [weak self] web, _ in
			// WebKit tells it on the main thread.
			MainActor.assumeIsolated { self?.colored(Color(web.underPageBackgroundColor)) }
		}
	}

	func open(_ url: URL?, in web: WKWebView) {
		let isBack = !isOpen && url != nil
		isOpen = url != nil
		guard let url else { return }
		if url == launch {
			if isLoaded, isBack {
				// The way is back, and the page never left: it need not wait for its next try.
				web.evaluateJavaScript("dispatchEvent(new Event('online'))")
				// Not at once: the views are being updated now.
				Task { self.loaded() }
			} else if !isLoaded, !web.isLoading {
				load(web)
			}
			return
		}
		launch = url
		load(web)
	}

	/// Loads the page by the launch link, at the place it is at.
	private func load(_ web: WKWebView) {
		guard let launch, var link = URLComponents(url: launch, resolvingAgainstBaseURL: false) else { return }
		if isLoaded, let place = web.url {
			let query = place.query().map { "?\($0)" } ?? ""
			link.queryItems?.append(URLQueryItem(name: "to", value: place.path() + query))
		}
		isLoaded = false
		if let address = link.url { web.load(URLRequest(url: address)) }
	}

	func webView(_ web: WKWebView, didFinish navigation: WKNavigation?) {
		// The launch link answers a page that only goes on to the app's own.
		guard web.url?.query()?.contains("token=") != true else { return }
		isLoaded = true
		loaded()
		colored(Color(web.underPageBackgroundColor))
	}

	func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation?, withError error: any Error) {
		Task {
			try? await Task.sleep(for: .seconds(1))
			if isOpen, !isLoaded, !web.isLoading { load(web) }
		}
	}

	/// iOS ends the process of a page in the background when it needs the memory.
	func webViewWebContentProcessDidTerminate(_ web: WKWebView) {
		load(web)
	}

	/// The server's own pages stay here, a link anywhere else opens in the person's browser.
	func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
		guard let url = action.request.url else { return .cancel }
		if let target = action.targetFrame, !target.isMainFrame { return .allow }
		if url.scheme == "about" || isOwn(url) { return .allow }
		if action.navigationType == .linkActivated { openOutside(url) }
		return .cancel
	}

	/// What the page opens as a window of its own.
	func webView(
		_ web: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
		windowFeatures: WKWindowFeatures
	) -> WKWebView? {
		guard let url = action.request.url else { return nil }
		if isOwn(url) { web.load(action.request) } else { openOutside(url) }
		return nil
	}

	private func isOwn(_ url: URL) -> Bool {
		url.scheme == launch?.scheme && url.host() == launch?.host() && url.port == launch?.port
	}

	private func openOutside(_ url: URL) {
		if ["http", "https", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
	}
}
