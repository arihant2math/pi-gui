// From Pi Roam (apps/roam-mac/PiKit/Sources/Pi/LoginEnvironment.swift), shortened.
//
// The environment the server runs in: the person's login shell's. An app opened from the Finder gets launchd's minimal
// environment (`PATH=/usr/bin:/bin:/usr/sbin:/sbin`), and the server, its hosts and the agent's tools inherit what it
// is started with: they would find neither `node` nor the API keys the person's terminal has. So the app reads the
// shell's environment before each start: the shell runs as a login shell and an interactive one (many people set
// `PATH` in `.zshrc`, which a login shell alone does not read) and prints its environment between two markers. What the
// app itself was launched with goes through the shell, so a variable given to the app reaches the server.

import Foundation

nonisolated enum LoginEnvironment {
	/// What a profile prints before or after the marker is no variable.
	private static let marker = "__PI_GUI_ENVIRONMENT__"

	/// Why the shell gave no environment, in words for the person.
	struct Failure: Error {
		let words: String
	}

	/// The login shell's environment. It fails when the shell could not start, ended without printing it, or has not
	/// printed it within half a minute (a profile that waits for something: the first time, macOS may ask whether the
	/// app may read a folder the profile looks into).
	@concurrent static func read() async throws(Failure) -> [String: String] {
		let shell = Process()
		let output = Pipe()
		let path = userShell()
		shell.executableURL = URL(filePath: path)
		shell.arguments = ["-l", "-i", "-c", "printf \(marker); /usr/bin/env -0; printf \(marker)"]
		// Without what launchd gives the app as an app: the server is no part of the app's job.
		shell.environment = ProcessInfo.processInfo.environment.filter {
			!$0.key.hasPrefix("XPC_") && $0.key != "__CFBundleIdentifier"
		}
		shell.standardInput = FileHandle.nullDevice
		shell.standardOutput = output
		shell.standardError = FileHandle.nullDevice
		do { try shell.run() } catch {
			throw Failure(words: "Your shell (\(path)) couldn't start. \(error.localizedDescription)")
		}
		// Read as it comes, never waiting for the pipe's end: a program the profile leaves running may hold it open.
		let reading = output.fileHandleForReading.fileDescriptor
		_ = fcntl(reading, F_SETFL, O_NONBLOCK)
		var printed = Data()
		var buffer = [UInt8](repeating: 0, count: 1 << 16)
		let patience = ContinuousClock.now + .seconds(30)
		while true {
			let ended = !shell.isRunning || .now > patience
			while case let count = Darwin.read(reading, &buffer, buffer.count), count > 0 {
				printed.append(buffer, count: count)
			}
			if let environment = parse(printed) { return environment }
			if ended { break }
			try? await Task.sleep(for: .milliseconds(20))
		}
		guard shell.isRunning else {
			let how = shell.terminationReason == .exit ? "exit status" : "signal"
			throw Failure(
				words: "Your shell (\(path)) ended without printing its environment (\(how) \(shell.terminationStatus)).")
		}
		// An interactive shell ignores a polite request to end.
		kill(shell.processIdentifier, SIGKILL)
		throw Failure(words: "Your shell (\(path)) took too long to start.")
	}

	/// The environment between the markers of `printed` (`env -0`: `NAME=value` entries, each ended by a NUL), without
	/// the shell's own bookkeeping; nil without both markers or without a `PATH`.
	private static func parse(_ printed: Data) -> [String: String]? {
		let parts = String(decoding: printed, as: UTF8.self).components(separatedBy: marker)
		guard parts.count >= 3 else { return nil }
		var environment: [String: String] = [:]
		for entry in parts[1].split(separator: "\0") {
			guard let equals = entry.firstIndex(of: "=") else { continue }
			environment[String(entry[..<equals])] = String(entry[entry.index(after: equals)...])
		}
		for name in ["SHLVL", "PWD", "OLDPWD", "_"] { environment.removeValue(forKey: name) }
		return environment["PATH"] == nil ? nil : environment
	}

	/// The person's login shell, as the user database names it; zsh, macOS's default, without one.
	private static func userShell() -> String {
		guard let entry = getpwuid(getuid()), let shell = entry.pointee.pw_shell, shell.pointee != 0 else {
			return "/bin/zsh"
		}
		return String(cString: shell)
	}
}
