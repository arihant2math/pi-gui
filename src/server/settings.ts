// pi's settings as the Settings screen reads and changes them: the merged values, each file's own, one key at a time.

import { homedir } from "node:os";
import { SettingsManager } from "@earendil-works/pi-coding-agent";
import type { ServerMethods } from "../protocol/methods.ts";
import { FileSettingsStorage } from "./pi-internal.ts";

/** The settings that hold in a folder, and what the person's file and the project's file each say. */
export function readSettings(
	agentDir: string,
	cwd: string | undefined,
	projectTrusted: boolean,
): ServerMethods["global.settings"]["result"] {
	const settings = SettingsManager.create(cwd ?? homedir(), agentDir, { projectTrusted });
	return {
		merged: { ...settings.getSettings() },
		global: { ...settings.getGlobalSettings() },
		project: { ...settings.getProjectSettings() },
	};
}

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
