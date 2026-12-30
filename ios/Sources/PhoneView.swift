// What the app shows: before the first pairing how to pair, then the Mac's page, covered while there is no way to the
// Mac. A drop of a few seconds covers nothing: the page says "Offline" itself and stays readable.

import AVFoundation
import SwiftUI
import VisionKit

struct PhoneView: View {
	@Environment(Phone.self) private var phone
	@State private var scans = false
	@State private var isCovered = true
	@State private var pageColor = Color(.systemBackground)

	var body: some View {
		@Bindable var phone = phone
		ZStack {
			if let mac = phone.mac {
				// The page starts below the status bar, as in a browser, and goes on in its colour above.
				PageView(launch: phone.tunnel.launch, loaded: { isCovered = false }, colored: { pageColor = $0 })
					.id(mac.id)
					.ignoresSafeArea(.container, edges: [.horizontal, .bottom])
					.background(pageColor, ignoresSafeAreaEdges: .all)
				if isCovered { cover(mac) }
			} else {
				Message(title: "Connect to your Mac", text: "Open Pi GUI on your Mac, press the phone button at the foot of the sidebar, and scan the code it shows.") {
					Button("Scan the code") { scans = true }.buttonStyle(.borderedProminent)
				}
			}
		}
		.task(id: phone.tunnel.state) {
			guard phone.tunnel.launch == nil else { return }
			if phone.tunnel.state == .connecting { try? await Task.sleep(for: .seconds(5)) }
			if !Task.isCancelled { isCovered = true }
		}
		.sheet(isPresented: $scans) {
			Scanner { pairing in
				scans = false
				isCovered = true
				phone.pair(pairing)
			}
		}
		.alert(
			"Connect to “\(phone.offered?.mac.name ?? "")”?",
			isPresented: Binding { phone.offered != nil } set: { if !$0 { phone.offered = nil } },
			presenting: phone.offered
		) { pairing in
			Button("Connect") {
				isCovered = true
				phone.pair(pairing)
			}
			Button("Cancel", role: .cancel) {}
		} message: { _ in
			Text("Only connect to a Mac of your own, with a code it shows you now.")
		}
	}

	@ViewBuilder private func cover(_ mac: Mac) -> some View {
		if phone.tunnel.state == .refused {
			Message(title: "\(mac.name) doesn’t know this phone", text: "The code was used or ran out, or this phone was removed there. Scan a new code to connect again.") {
				Button("Scan the code") { scans = true }.buttonStyle(.borderedProminent)
			}
		} else {
			Message(title: "Connecting to \(mac.name)…", text: "If this takes long, check that it’s awake, that Pi GUI is open and that phone access is on.") {
				ProgressView()
				Button("Connect to another Mac") { phone.forget() }
			}
		}
	}
}

/// A screen of words, with what can be done about them.
private struct Message<Actions: View>: View {
	let title: String
	let text: String
	@ViewBuilder let actions: Actions

	var body: some View {
		VStack(spacing: 16) {
			Text(title).font(.title2.bold())
			Text(text).foregroundStyle(.secondary)
			actions.padding(.top, 8)
		}
		.multilineTextAlignment(.center)
		.padding(32)
		.frame(maxWidth: .infinity, maxHeight: .infinity)
		.background(Color(.systemBackground))
	}
}

/// The camera, looking for the Mac's code.
private struct Scanner: View {
	let found: (Pairing) -> Void
	@State private var isAllowed: Bool?

	var body: some View {
		Group {
			if !DataScannerViewController.isSupported {
				Message(title: "This device can’t scan codes", text: "Pi GUI needs an iPhone with a newer camera.") {}
			} else if isAllowed == true {
				Camera(found: found).ignoresSafeArea()
			} else if isAllowed == false {
				Message(title: "Pi GUI can’t use the camera", text: "Allow it in Settings to scan the code, or scan the code with the Camera app.") {
					Button("Open Settings") {
						if let settings = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(settings) }
					}
				}
			}
		}
		.task { isAllowed = await AVCaptureDevice.requestAccess(for: .video) }
	}
}

private struct Camera: UIViewControllerRepresentable {
	let found: (Pairing) -> Void

	func makeCoordinator() -> Finder { Finder(found: found) }

	func makeUIViewController(context: Context) -> DataScannerViewController {
		let scanner = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])])
		scanner.delegate = context.coordinator
		// It scans only once it is on screen.
		Task { try? scanner.startScanning() }
		return scanner
	}

	func updateUIViewController(_ scanner: DataScannerViewController, context: Context) {}

	final class Finder: DataScannerViewControllerDelegate {
		private var found: ((Pairing) -> Void)?

		init(found: @escaping (Pairing) -> Void) { self.found = found }

		func dataScanner(
			_ scanner: DataScannerViewController, didAdd added: [RecognizedItem], allItems: [RecognizedItem]
		) {
			for case .barcode(let code) in added {
				guard let url = code.payloadStringValue.flatMap(URL.init(string:)), let pairing = Pairing(url) else {
					continue
				}
				scanner.stopScanning()
				found?(pairing)
				found = nil
				return
			}
		}
	}
}
