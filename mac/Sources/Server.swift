// The server whose page the windows show: pi-gui's, run from the checkout this app was built from (`PiGuiCheckout` in
// the Info.plist, written by build-app.sh) as a child process in the person's login environment
// (LoginEnvironment.swift). It prints its address, the token in it, once it listens. The app writes that address to a
// file of its own, so a second copy of the app uses the running server rather than starting another: it asks the
// server named there and takes it when it accepts the address's token. The server stops with the app, however the app
// went: its standard input is a pipe the app holds, and when that closes the server ends its sessions and then itself,
// in its own time. The app neither signals it nor waits for it, so a quit never cuts that short.

import Foundation
import Observation

@Observable
final class Server {
	enum State: Equatable {
		case starting
		/// Listening at this address, its launch link.
		case running(URL)
		/// It never listened.
		case failed
		/// It listened, and ended.
		case stopped
	}

	private(set) var state = State.starting
	/// The last lines the server printed: why it failed or stopped.
	private(set) var lastLines: [String] = []
	/// The server's process, while this app started the one that runs.
	@ObservationIgnored private var process: Process?
	@ObservationIgnored private var isStarting = false

	/// Where the app keeps the running server's address, for the person alone to read.
	private static let record = URL.applicationSupportDirectory
		.appending(path: Bundle.main.bundleIdentifier ?? "pi-gui").appending(path: "server")

	init() {
		Task { await start() }
	}

	/// Finds the running server, or starts one. Does nothing to a server that answers.
	func start() async {
		guard !isStarting else { return }
		isStarting = true
		defer { isStarting = false }
		if let url = (try? String(contentsOf: Self.record, encoding: .utf8)).flatMap(URL.init(string:)),
			await Self.takes(url)
		{
			state = .running(url)
			return
		}
		state = .starting
		lastLines = []
		guard let checkout = Bundle.main.object(forInfoDictionaryKey: "PiGuiCheckout") as? String else {
			lastLines = ["This copy of the app doesn't say where pi-gui is. Build it with mac/build-app.sh."]
			state = .failed
			return
		}
		let environment: [String: String]
		do { environment = try await LoginEnvironment.read() } catch {
			lastLines = [error.words]
			state = .failed
			return
		}
		let process = Process()
		let output = Pipe()
		process.executableURL = URL(filePath: "/usr/bin/env")
		// A port of the app's own: the page's address, by which the web view keeps what the page stores on this
		// device, stays the same whether or not pi-gui also runs in a terminal. Standard input is a pipe the app
		// holds and never writes to: the server stops when it closes.
		// `--another`: the app has looked for a running server itself, just above.
		process.arguments = [
			"node", "\(checkout)/bin/pi-gui.ts", "--no-open", "--port", "4746", "--until-stdin-closes", "--another",
		]
		process.environment = environment
		process.currentDirectoryURL = .homeDirectory
		process.standardInput = Pipe()
		process.standardOutput = output
		process.standardError = output
		process.terminationHandler = { [weak self] process in Task { @MainActor in self?.ended(process) } }
		do {
			try process.run()
		} catch {
			lastLines = [error.localizedDescription]
			state = .failed
			return
		}
		self.process = process
		Task { [weak self] in
			// A read that fails ends the reading, as the pipe's end does.
			do { for try await line in output.fileHandleForReading.bytes.lines { self?.printed(line, by: process) } } catch {}
		}
	}

	/// A line of the server's output: its address, once; any other is kept among the last few, to say why it ended.
	private func printed(_ line: String, by process: Process) {
		guard state == .starting, self.process === process, let url = URL(string: line), url.scheme == "http",
			url.query()?.hasPrefix("token=") == true
		else {
			// Without a stack's frames, which would push the error's own line out.
			let words = line.trimmingCharacters(in: .whitespaces)
			if !words.isEmpty, !words.hasPrefix("at ") { lastLines = (lastLines + [line]).suffix(6) }
			return
		}
		try? FileManager.default.createDirectory(
			at: Self.record.deletingLastPathComponent(), withIntermediateDirectories: true)
		FileManager.default.createFile(
			atPath: Self.record.path(percentEncoded: false), contents: Data(line.utf8),
			attributes: [.posixPermissions: 0o600])
		state = .running(url)
	}

	private func ended(_ process: Process) {
		guard process === self.process else { return }
		self.process = nil
		try? FileManager.default.removeItem(at: Self.record)
		if lastLines.isEmpty, process.terminationReason == .uncaughtSignal {
			lastLines = ["Ended by signal \(process.terminationStatus)."]
		}
		state = state == .starting ? .failed : .stopped
	}

	/// Whether a server takes `url`, its launch link, as a browser opening the link finds: it answers the link's
	/// token with its cookie, named after its port. Not so when nothing there does within five seconds: no server,
	/// one that is ending and listens no more, or another program on its port.
	static func takes(_ url: URL) async -> Bool {
		let configuration = URLSessionConfiguration.ephemeral
		configuration.timeoutIntervalForResource = 5
		let session = URLSession(configuration: configuration)
		// A session is kept until it is told to end.
		defer { session.finishTasksAndInvalidate() }
		guard let port = url.port, (try? await session.data(from: url)) != nil else { return false }
		let cookies = session.configuration.httpCookieStorage?.cookies(for: url) ?? []
		return cookies.contains { $0.name == "pi-gui-\(port)" }
	}
}
