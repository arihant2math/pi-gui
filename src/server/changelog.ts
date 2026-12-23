// The changelog of the pi this app runs, and the part of it the person has not been shown. pi keeps the last version
// whose notes it showed in its settings (`lastChangelogVersion`); the terminal and this app share it, so a version's
// notes show once, in whichever of the two runs that version first.

import { homedir } from "node:os";
import { join } from "node:path";
import { getPackageDir, SettingsManager } from "@earendil-works/pi-coding-agent";
import { type ChangelogEntry, getNewEntries, normalizeChangelogLinks, parseChangelog } from "../host/pi-internal.ts";
import type { ServerMethods } from "../protocol/methods.ts";

function markdownOf(entries: ChangelogEntry[]): string {
	return entries.map((entry) => normalizeChangelogLinks(entry.content, entry)).join("\n\n");
}

/** The whole changelog, newest first, and what of it is new since the version pi last showed. */
export function readChangelog(agentDir: string): ServerMethods["global.changelog"]["result"] {
	const entries = parseChangelog(join(getPackageDir(), "CHANGELOG.md"));
	const settings = SettingsManager.create(homedir(), agentDir, { projectTrusted: false });
	const last = settings.getLastChangelogVersion();
	const unseen = last === undefined ? undefined : getNewEntries(entries, last);
	return {
		markdown: markdownOf(entries),
		unseen: unseen === undefined || unseen.length === 0 ? undefined : markdownOf(unseen),
		// A first run, or a saved version that names none: pi records its own without showing anything.
		recorded: unseen !== undefined,
	};
}
