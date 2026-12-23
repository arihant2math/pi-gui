// pi's settings files, changed one key at a time: the way every write of a key goes, the server's for the Settings
// screen and a host's for a key pi has no setter for.
//
// pi's settings manager sets only the keys pi knows, and pi does not export the lock its files are written under. pi
// is pinned, so the lock is loaded from its files.

import { homedir } from "node:os";

const { FileSettingsStorage } = (await import(
	new URL("./core/settings-manager.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
)) as {
	FileSettingsStorage: new (
		cwd: string,
		agentDir: string,
	) => { withLock(scope: "global" | "project", change: (current: string | undefined) => string | undefined): void };
};

/**
 * Change one setting in the person's file, or in a project's when `project` names its folder, under the lock every pi
 * process takes, leaving every other key as it is. `key` is a path with dots ("compaction.enabled"); a null value
 * removes the key.
 */
export function writeSetting(agentDir: string, project: string | undefined, key: string, value: unknown): void {
	const path = key.split(".");
	if (path.some((part) => part === "" || part === "__proto__")) throw new Error(`"${key}" is not a setting.`);
	const last = path.pop() as string;
	const scope = project === undefined ? "global" : "project";
	new FileSettingsStorage(project ?? homedir(), agentDir).withLock(scope, (current) => {
		const settings: Record<string, unknown> = current ? JSON.parse(current.replace(/^\uFEFF/, "")) : {};
		let parent = settings;
		for (const part of path) {
			const child = parent[part];
			const group = typeof child === "object" && child !== null && !Array.isArray(child) ? child : {};
			parent[part] = group;
			parent = group as Record<string, unknown>;
		}
		if (value === null || value === undefined) delete parent[last];
		else parent[last] = value;
		return JSON.stringify(settings, null, 2);
	});
}
