// The iPhone app of pi-gui: the Mac's own page, in a web view of this phone's, over a connection of its own to the Mac
// (Tunnel.swift). The person pairs it once by scanning the code the Mac shows; from then on it connects whenever it is
// in front and phone access is on there. In the background it hangs up, so the Mac can tell that nobody looks.

import SwiftUI

@main
struct PiGuiApp: App {
	@State private var phone = Phone()
	@Environment(\.scenePhase) private var phase

	var body: some Scene {
		WindowGroup {
			PhoneView().environment(phone)
				.onOpenURL { phone.offered = Pairing($0) }
				.onChange(of: phase, initial: true) {
					switch phase {
					case .active: phone.connect()
					case .background: phone.hangUp()
					default: break
					}
				}
		}
	}
}
