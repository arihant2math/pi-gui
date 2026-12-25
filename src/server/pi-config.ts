// What pi is configured with that the Settings screen shows but leaves to the person to write: key bindings, and the
// models of `models.json`.

import { unwatchFile, watchFile } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Keybindings, ModelConfig } from "../host/pi-internal.ts";
import type { ServerMethods } from "../protocol/methods.ts";

/**
 * The keys bound to each of pi's actions: its defaults under the person's `keybindings.json`, or the defaults alone and
 * what is wrong with the file when pi couldn't read it.
 */
export function readKeybindings(agentDir: string): ServerMethods["global.keybindings"]["result"] {
	const bindings = Keybindings.create(agentDir);
	const keys = Object.entries(bindings.getEffectiveConfig()).map(([action, keys]) => [action, [keys ?? []].flat()]);
	// pi's words name the file first; the page names it in its own.
	const error = bindings
		.getLoadError()
		?.replace(`Invalid keybindings file ${join(agentDir, "keybindings.json")}: `, "");
	return { keys: Object.fromEntries(keys), error };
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
	return watch(join(agentDir, "keybindings.json"), changed);
}

/**
 * Call `changed` whenever `models.json` is written, made or removed; the result stops it. Not for a file pi can't
 * read, as one saved half-written: pi takes it for an empty one, and every open session would lose the models it is at
 * work with.
 */
export function watchModels(agentDir: string, changed: () => void): () => void {
	const file = join(agentDir, "models.json");
	return watch(file, async () => {
		if (!(await ModelConfig.load(file)).getError()) changed();
	});
}

/** Call `changed` whenever `file` is written, made or removed; the result stops it. */
function watch(file: string, changed: () => void): () => void {
	// Looked at once a second rather than watched: the file may not be there yet, an editor may replace it, and a link
	// to it from a folder of dotfiles changes where a watch of the agent directory sees nothing.
	const listener = () => changed();
	watchFile(file, { interval: 1000 }, listener);
	return () => unwatchFile(file, listener);
}
