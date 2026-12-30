// What this phone keeps: its secret key, in the keychain, and the Mac it is paired with; and its connection to that Mac
// while the app is in front.

import IrohLib
import Security
import SwiftUI

@MainActor @Observable
final class Phone {
	let tunnel = Tunnel()
	/// The Mac the page is of; none before the first pairing.
	private(set) var mac: Mac? = UserDefaults.standard.data(forKey: "mac").flatMap {
		try? JSONDecoder().decode(Mac.self, from: $0)
	}
	/// A pairing link opened from outside the app, which the person is asked about: anyone can write one.
	var offered: Pairing?

	/// The secret of a code just scanned, until the Mac took it.
	@ObservationIgnored private var secret: String?
	@ObservationIgnored private var running: Task<Void, Never>?

	/// Pairs with the Mac whose code was scanned, in place of any other.
	func pair(_ pairing: Pairing) {
		hangUp()
		secret = pairing.secret
		keep(pairing.mac)
		connect()
	}

	/// Forgets the Mac.
	func forget() {
		hangUp()
		keep(nil)
	}

	/// Connects to the Mac, unless it is connected or trying to.
	func connect() {
		guard running == nil, let mac else { return }
		running = Task {
			await tunnel.run(to: mac, key: Self.key(), name: UIDevice.current.name, secret: secret) { secret = nil }
		}
	}

	/// Hangs up, and stops trying.
	func hangUp() {
		running?.cancel()
		running = nil
	}

	private func keep(_ mac: Mac?) {
		self.mac = mac
		UserDefaults.standard.set(mac.flatMap { try? JSONEncoder().encode($0) }, forKey: "mac")
	}

	/// This phone's secret key, made the first time it is asked for. It never leaves this phone.
	private static func key() -> Data {
		let item: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "dev.anaren.pi-gui.key"]
		var found: CFTypeRef?
		if SecItemCopyMatching(item.merging([kSecReturnData: true]) { $1 } as CFDictionary, &found) == errSecSuccess,
			let key = found as? Data
		{
			return key
		}
		let key = SecretKey.generate().toBytes()
		let kept: [CFString: Any] = [
			kSecValueData: key, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
		]
		SecItemAdd(item.merging(kept) { $1 } as CFDictionary, nil)
		return key
	}
}
