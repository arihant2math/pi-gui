// Parts of pi its package does not export, loaded from its files. pi is pinned, so they stay where they are. Each is
// typed here by what the server uses of it, because the package's export map hides their declarations too.

import type { KeybindingsManager, LoadedMcpConfig, SessionInfo } from "@earendil-works/pi-coding-agent";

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

/** pi's settings files behind the lock every pi process takes to write them. */
export const { FileSettingsStorage } = await load<{
	FileSettingsStorage: new (
		cwd: string,
		agentDir: string,
	) => { withLock(scope: "global" | "project", change: (current: string | undefined) => string | undefined): void };
}>("./core/settings-manager.js");

/** The MCP servers of `mcp.json`, the person's and a trusted project's, merged as pi merges them. */
export const { loadMcpConfig } = await load<{
	loadMcpConfig(options: { agentDir: string; cwd: string; projectTrusted: boolean }): LoadedMcpConfig;
}>("./extensions/mcp/config.js");

/** The search of pi's session picker: tokens, `"phrases"` and `re:` patterns over name, id, folder and messages. */
export const { parseSearchQuery, matchSession } = await load<{
	parseSearchQuery(query: string): ParsedSearch;
	matchSession(session: SessionInfo, parsed: ParsedSearch): { matches: boolean; score: number };
}>("./modes/interactive/components/session-selector-search.js");
