// Parts of pi its package does not export, loaded from its files. pi is pinned, so they stay where they are. Each is
// typed here by what the server uses of it, because the package's export map hides their declarations too.

import type { Api, Model } from "@earendil-works/pi-ai";
import type { KeybindingsManager, ModelRuntime, SessionInfo } from "@earendil-works/pi-coding-agent";

const index = import.meta.resolve("@earendil-works/pi-coding-agent");

function load<T>(path: string): Promise<T> {
	return import(new URL(path, index).href);
}

/** How pi's session picker reads what was typed into its search. */
export interface ParsedSearch {
	tokens: { kind: "fuzzy" | "phrase"; value: string }[];
	regex: RegExp | null;
	error?: string;
}

/** pi's key bindings: its defaults under the person's `keybindings.json`. */
export const { KeybindingsManager: Keybindings } = await load<{
	KeybindingsManager: { create(agentDir: string): KeybindingsManager };
}>("./core/keybindings.js");

/** The model pi starts each provider with, by the provider's id, and how pi finds the model a session starts on. */
export const { defaultModelPerProvider, findInitialModel } = await load<{
	defaultModelPerProvider: Partial<Record<string, string>>;
	findInitialModel(options: {
		scopedModels: [];
		isContinuing: boolean;
		defaultProvider: string | undefined;
		defaultModelId: string | undefined;
		modelRuntime: ModelRuntime;
	}): Promise<{ model: Model<Api> | undefined }>;
}>("./core/model-resolver.js");

/** The search of pi's session picker: tokens, `"phrases"` and `re:` patterns over name, id, folder and messages. */
export const { parseSearchQuery, matchSession } = await load<{
	parseSearchQuery(query: string): ParsedSearch;
	matchSession(session: SessionInfo, parsed: ParsedSearch): { matches: boolean; score: number };
}>("./modes/interactive/components/session-selector-search.js");

/** One version's notes in pi's changelog. */
export interface ChangelogEntry {
	major: number;
	minor: number;
	patch: number;
	content: string;
}

/** pi's changelog, read as pi's `/changelog` and its "What's New" read it. */
export const { parseChangelog, getNewEntries, normalizeChangelogLinks } = await load<{
	parseChangelog(path: string): ChangelogEntry[];
	/** The entries above `lastVersion`; nothing when it names no version. */
	getNewEntries(entries: ChangelogEntry[], lastVersion: string): ChangelogEntry[] | undefined;
	normalizeChangelogLinks(markdown: string, version: ChangelogEntry): string;
}>("./utils/changelog.js");
