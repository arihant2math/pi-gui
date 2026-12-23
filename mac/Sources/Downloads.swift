// From Pi Roam (apps/roam-mac/PiKit/Sources/Page/Downloads.swift), without its list of downloads.
//
// A file the page offers (a link with `download`, an answer with `Content-Disposition: attachment`) is saved into the
// person's Downloads folder without asking where, as Safari does by default.
//
// SwiftUI's `WebPage` has no download API (the macOS 27.2 SDK), and its own navigation delegate takes none of WebKit's
// downloads, which WebKit then cancels. SwiftUI's `WebView` still shows a `WKWebView`: this object becomes its
// navigation delegate in front of `WebPage`'s own, hands every call it does not take on to that one (the runtime's
// forwarding) and takes the two download calls. Public API only, but it leans on `WebPage` keeping a delegate of its
// own on the web view: once `WebPage` has a download API, this goes.

import AppKit
import WebKit

final class Downloads: NSObject, WKNavigationDelegate, WKDownloadDelegate {
	/// The delegate `WebPage` set, which gets every other call. Read by the runtime's forwarding, off the main actor.
	nonisolated(unsafe) private var inner: (any WKNavigationDelegate)?
	/// Where each download under way goes.
	private var files: [WKDownload: URL] = [:]

	/// Puts itself in front of the navigation delegate of the web view in `window`; whether a download decided now
	/// comes here.
	func take(from window: NSWindow?) -> Bool {
		guard let view = window?.contentView?.webView else { return false }
		if view.navigationDelegate !== self {
			inner = view.navigationDelegate
			view.navigationDelegate = self
		}
		return inner != nil
	}

	nonisolated override func responds(to selector: Selector!) -> Bool {
		super.responds(to: selector) || inner?.responds(to: selector) == true
	}

	nonisolated override func forwardingTarget(for selector: Selector!) -> Any? {
		super.responds(to: selector) ? nil : inner
	}

	func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
		download.delegate = self
	}

	func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
		download.delegate = self
	}

	/// A new file in the Downloads folder under the name WebKit suggests, numbered as Finder numbers a second one
	/// (`notes 2.md`): WebKit writes only into a file that does not exist yet. A name a download under way was given
	/// counts as taken before its file is there, so no two share one and a failed one removes only its own.
	func download(
		_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String
	) async -> URL? {
		let folder = URL.downloadsDirectory
		try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		let name = suggestedFilename as NSString
		let ending = name.pathExtension.isEmpty ? "" : ".\(name.pathExtension)"
		var file = folder.appending(path: suggestedFilename)
		var number = 2
		while files.values.contains(file) || FileManager.default.fileExists(atPath: file.path(percentEncoded: false)) {
			file = folder.appending(path: "\(name.deletingPathExtension) \(number)\(ending)")
			number += 1
		}
		files[download] = file
		return file
	}

	/// Bounces the Dock's Downloads stack, as a browser's download does.
	func downloadDidFinish(_ download: WKDownload) {
		guard let file = files.removeValue(forKey: download) else { return }
		DistributedNotificationCenter.default().post(
			name: Notification.Name("com.apple.DownloadFileFinished"), object: file.path(percentEncoded: false))
	}

	/// What a failed download wrote is removed.
	func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
		if let file = files.removeValue(forKey: download) { try? FileManager.default.removeItem(at: file) }
	}
}

extension NSView {
	/// The first web view in this view.
	var webView: WKWebView? {
		(self as? WKWebView) ?? subviews.lazy.compactMap(\.webView).first
	}
}
