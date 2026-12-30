// The way to the Mac: an iroh connection to it by its public key, and a listener on this phone at the very address
// pi-gui's server has on the Mac. Every connection the page makes to that address goes to the Mac as one stream, where
// it is joined to the server (src/server/phone-link.ts says how, and what the two say first). So the page is the one
// the Mac shows, and nothing in it knows of the phone.

import Foundation
import IrohLib
import Network
import Observation

/// The Mac this phone is paired with.
struct Mac: Codable, Equatable {
	/// Its public key.
	let id: String
	let name: String
}

/// What the Mac's QR code says: which Mac, and the secret that lets this phone in the first time.
struct Pairing: Equatable {
	let mac: Mac
	let secret: String

	/// Reads `pigui://pair?mac=…&secret=…&name=…`.
	init?(_ url: URL) {
		guard url.scheme == "pigui", url.host() == "pair",
			let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
		else { return nil }
		// The link is written as a form's fields are, a space as "+".
		let value = { name in
			items.first { $0.name == name }?.value?.replacing("+", with: " ")
		}
		guard let id = value("mac"), (try? EndpointId.fromString(s: id)) != nil, let secret = value("secret") else {
			return nil
		}
		mac = Mac(id: id, name: value("name") ?? "your Mac")
		self.secret = secret
	}
}

/// Keeps this phone connected to the Mac.
@MainActor @Observable
final class Tunnel {
	enum State: Equatable {
		/// Trying, for as long as it takes: the Mac may be asleep, or phone access off.
		case connecting
		/// The server's launch link, which loads on this phone too.
		case connected(URL)
		/// The Mac doesn't know this phone, or no longer.
		case refused
	}

	private(set) var state = State.connecting

	/// The server's launch link while there is a way to it.
	var launch: URL? {
		if case .connected(let url) = state { url } else { nil }
	}

	nonisolated private static let alpn = Data("pi-gui/1".utf8)

	nonisolated private struct Greeting: Encodable {
		let name: String
		let secret: String?
	}

	nonisolated private struct Answer: Decodable {
		let url: URL?
	}

	/// Connects to `mac` and stays connected until the task is cancelled or the Mac refuses. `key` is this phone's
	/// secret key, `paired` hears of the first time the Mac let it in.
	func run(to mac: Mac, key: Data, name: String, secret: String?, paired: () -> Void) async {
		state = .connecting
		var secret = secret
		while !Task.isCancelled {
			// A new endpoint each time: iOS takes the sockets of an app it suspended.
			if let endpoint = try? await Endpoint.bind(
				options: EndpointOptions(preset: presetN0(), secretKey: key))
			{
				await withTaskCancellationHandler {
					do {
						let id = try EndpointId.fromString(s: mac.id)
						let connection = try await endpoint.connect(
							addr: EndpointAddr(id: id, relayUrl: nil, addresses: []), alpn: Self.alpn)
						if let url = try await Self.greet(connection, Greeting(name: name, secret: secret)) {
							secret = nil
							paired()
							let listener = try await Self.listen(at: url, connection)
							if !Task.isCancelled { state = .connected(url) }
							_ = await connection.closed()
							listener.cancel()
							if !Task.isCancelled { state = .connecting }
						} else if !Task.isCancelled {
							state = .refused
						}
					} catch {}
				} onCancel: {
					Task { try? await endpoint.close() }
				}
				try? await endpoint.close()
			}
			if state == .refused { return }
			try? await Task.sleep(for: .seconds(1))
		}
	}

	/// Says who this phone is; answers the server's launch link, or nothing where the Mac refuses.
	nonisolated private static func greet(_ connection: Connection, _ greeting: Greeting) async throws -> URL? {
		let stream = try await connection.openBi()
		try await stream.send().writeAll(buf: JSONEncoder().encode(greeting))
		try await stream.send().finish()
		return try JSONDecoder().decode(Answer.self, from: await stream.recv().readToEnd(sizeLimit: 4096)).url
	}

	/// Listens at the server's address on this phone, for this phone alone, and passes what comes on to the Mac.
	nonisolated private static func listen(at url: URL, _ connection: Connection) async throws -> NWListener {
		let parameters = NWParameters.tcp
		parameters.allowLocalEndpointReuse = true
		let port = url.port.flatMap { NWEndpoint.Port(rawValue: UInt16($0)) } ?? .http
		parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: port)
		let listener = try NWListener(using: parameters)
		listener.newConnectionHandler = { local in
			local.start(queue: .global())
			Task { await join(local, connection) }
		}
		try await withCheckedThrowingContinuation { (ready: CheckedContinuation<Void, any Error>) in
			listener.stateUpdateHandler = { state in
				switch state {
				case .ready: ready.resume()
				case .failed(let error): ready.resume(throwing: error)
				default: return
				}
				listener.stateUpdateHandler = nil
			}
			listener.start(queue: .global())
		}
		return listener
	}

	/// Joins one of the page's connections to a stream of its own, until both sides are done or one hangs up.
	nonisolated private static func join(_ local: NWConnection, _ connection: Connection) async {
		defer { local.cancel() }
		guard let stream = try? await connection.openBi() else { return }
		let (send, recv) = (stream.send(), stream.recv())
		do {
			try await withThrowingTaskGroup { group in
				group.addTask {
					while let data = try await local.next() { try await send.writeAll(buf: data) }
					try await send.finish()
				}
				group.addTask {
					while true {
						let data = try await recv.read(sizeLimit: 65_536)
						try await local.pass(data)
						if data.isEmpty { return }
					}
				}
				// The first to fail ends the other, which waits on a side that is gone.
				do {
					for try await _ in group {}
				} catch {
					local.cancel()
					try? await send.reset(errorCode: 0)
					try? await recv.stop(errorCode: 0)
					throw error
				}
			}
		} catch {}
	}
}

extension NWConnection {
	/// The next bytes, or nothing once the other side is done.
	fileprivate func next() async throws -> Data? {
		try await withCheckedThrowingContinuation { next in
			receive(minimumIncompleteLength: 1, maximumLength: 65_536) { data, _, _, error in
				if let error { next.resume(throwing: error) } else { next.resume(returning: data) }
			}
		}
	}

	/// Sends `data`; none is the end.
	fileprivate func pass(_ data: Data) async throws {
		try await withCheckedThrowingContinuation { (sent: CheckedContinuation<Void, any Error>) in
			send(
				content: data.isEmpty ? nil : data, contentContext: data.isEmpty ? .finalMessage : .defaultMessage,
				isComplete: data.isEmpty,
				completion: .contentProcessed { error in
					if let error { sent.resume(throwing: error) } else { sent.resume() }
				})
		}
	}
}
