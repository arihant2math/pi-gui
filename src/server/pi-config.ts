// What pi is configured with that the Settings screen shows but leaves to the person to write: key bindings.

import { unwatchFile, watchFile } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Keybindings } from "../host/pi-internal.ts";

/** The keys bound to each of pi's actions: its defaults under the person's `keybindings.json`. */
export function readKeybindings(agentDir: string): Record<string, string[]> {
	const bindings = Keybindings.create(agentDir).getEffectiveConfig();
	return Object.fromEntries(Object.entries(bindings).map(([action, keys]) => [action, [keys ?? []].flat()]));
}

/** Make the person's `keybindings.json`, binding nothing, if `path` is it and it isn't there: pi never makes it. */
export async function makeKeybindings(agentDir: string, path: string): Promise<void> {
	if (resolve(path) !== resolve(agentDir, "keybindings.json")) return;
	await writeFile(path, "{}\n", { flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "EEXIST") throw error;
	});
}

/** Call `changed` whenever the person's `keybindings.json` is written, made or removed; the result stops it. */
export function watchKeybindings(agentDir: string, changed: () => void): () => void {
	const file = join(agentDir, "keybindings.json");
	// Looked at once a second rather than watched: the file may not be there yet, an editor may replace it, and a link
	// to it from a folder of dotfiles changes where a watch of the agent directory sees nothing.
	const listener = () => changed();
	watchFile(file, { interval: 1000 }, listener);
	return () => unwatchFile(file, listener);
}
