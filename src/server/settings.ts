// pi's settings as the Settings screen reads them: the merged values, each file's own and what is wrong with a file
// pi couldn't read. A change of one goes through `host/settings-file.ts`.

import { homedir } from "node:os";
import { SettingsManager } from "@earendil-works/pi-coding-agent";
import type { ServerMethods } from "../protocol/methods.ts";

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
		errors: settings
			.drainErrors()
			.map(({ scope, path = "settings.json", error }) => ({ scope, path, why: error.message })),
	};
}
