// What pi is configured with that the Settings screen only reads: key bindings.

import { Keybindings } from "../host/pi-internal.ts";

/** The keys bound to each of pi's actions: its defaults under the person's `keybindings.json`. */
export function readKeybindings(agentDir: string): Record<string, string[]> {
	const bindings = Keybindings.create(agentDir).getEffectiveConfig();
	return Object.fromEntries(Object.entries(bindings).map(([action, keys]) => [action, [keys ?? []].flat()]));
}
