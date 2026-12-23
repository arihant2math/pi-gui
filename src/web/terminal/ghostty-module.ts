// From Pi Roam (apps/roam/plugins/terminals/ghostty-module.ts), its asset import as this page's build gives one.
//
// libghostty-vt on the page: its wasm instantiated once, when a terminal first shows, shared by every terminal view.
// Its URL comes from the asset import, so nothing loads with the page's script.

import { Ghostty } from "./ghostty.ts";
import wasm from "./vendor/ghostty/ghostty-vt.wasm";

let loaded: Promise<Ghostty> | undefined;

/** The page's libghostty-vt, loaded at the first call. */
export function loadGhostty(): Promise<Ghostty> {
	if (loaded === undefined) {
		loaded = fetch(wasm)
			.then((response) => {
				if (!response.ok) throw new Error(`libghostty-vt answered ${response.status}`);
				return response.arrayBuffer();
			})
			.then((bytes) => Ghostty.load(bytes));
		// A failed load is tried again by the next terminal shown.
		loaded.catch(() => {
			loaded = undefined;
		});
	}
	return loaded;
}
