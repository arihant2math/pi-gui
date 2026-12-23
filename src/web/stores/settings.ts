// pi's settings as the page reads them, page-wide: the person's file, and merged with it a folder's own where one is
// named. Read once per connection and folder, when something first asks, and again whenever a setting changes
// anywhere. What was read stays while it is read again, and if that fails.

import { useSyncExternalStore } from "react";
import type { Methods } from "../../protocol/methods.ts";
import { type Server, useServer } from "../transport/server.ts";

/** What `global.settings` answers: the merged settings, and each file's own. */
export type Settings = Methods["global.settings"]["result"];

/** A folder's settings as far as they are read: none until then, and `failed` when the last reading didn't answer. */
export interface SettingsRead {
	readonly settings: Settings | undefined;
	readonly failed: boolean;
}

interface Folder {
	read: SettingsRead;
	/** Counts the readings: only the latest one's answer is taken. */
	asked: number;
	listeners: Set<() => void>;
}

const UNREAD: SettingsRead = { settings: undefined, failed: false };
const stores = new WeakMap<Server, Map<string | undefined, Folder>>();

function reread(server: Server, cwd: string | undefined, folder: Folder): Promise<void> {
	const mine = ++folder.asked;
	const take = (read: SettingsRead) => {
		if (mine !== folder.asked) return;
		folder.read = read;
		for (const changed of folder.listeners) changed();
	};
	return server.call("global.settings", { cwd }).then(
		(settings) => take({ settings, failed: false }),
		() => take({ settings: folder.read.settings, failed: true }),
	);
}

function folderOf(server: Server, cwd: string | undefined): Folder {
	let folders = stores.get(server);
	if (folders === undefined) {
		const all = new Map<string | undefined, Folder>();
		stores.set(server, all);
		server.on("global.changed", ({ what }) => {
			if (what === "settings") for (const [each, folder] of all) void reread(server, each, folder);
		});
		folders = all;
	}
	let folder = folders.get(cwd);
	if (folder === undefined) {
		folder = { read: UNREAD, asked: 0, listeners: new Set() };
		folders.set(cwd, folder);
		void reread(server, cwd, folder);
	}
	return folder;
}

/** Reads the settings of `cwd` again; settles once they show, or once the reading failed. */
export function rereadSettings(server: Server, cwd?: string): Promise<void> {
	return reread(server, cwd, folderOf(server, cwd));
}

/** pi's settings for a session working in `cwd`, or the person's alone without one, followed. */
export function useSettings(cwd?: string): SettingsRead {
	const folder = folderOf(useServer(), cwd);
	return useSyncExternalStore(
		(changed) => {
			folder.listeners.add(changed);
			return () => folder.listeners.delete(changed);
		},
		() => folder.read,
	);
}
