// Everything pi-gui uses of pi that pi's package does not export, in this one place: files loaded past the package's
// export map, and two private parts of its objects. pi is pinned. When another version moves or renames one of these,
// this module fails as it loads, or where the part is used, and says which part: nothing breaks later in a way nobody
// can read. Each is typed here by what pi-gui uses of it, because the export map hides the declarations too.

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Api, AuthResult, Model } from "@earendil-works/pi-ai";
import {
	type AgentSession,
	type KeybindingsManager,
	type LoadedMcpConfig,
	type McpServerEntry,
	type McpTransportFactory,
	type ModelRuntime,
	type SessionInfo,
	type SettingsManager,
	type Theme,
	VERSION,
} from "@earendil-works/pi-coding-agent";
import type { McpExposure } from "../protocol/session.ts";

const index = import.meta.resolve("@earendil-works/pi-coding-agent");

function changed(part: string): Error {
	return new Error(`pi ${VERSION} is not the pi this app was built for: it has no ${part}.`);
}

/** One of pi's files, with every name in `parts` checked to be there as the kind of thing it is used as. */
async function load<T extends object>(path: string, parts: { [K in keyof T]: "function" | "object" }): Promise<T> {
	const module: Record<string, unknown> = await import(new URL(path, index).href).catch(() => ({}));
	for (const [name, kind] of Object.entries(parts)) {
		if (typeof module[name] !== kind) throw changed(`${name} in ${path}`);
	}
	return module as T;
}

/** pi's key bindings: its defaults under the person's `keybindings.json`. */
export const { KeybindingsManager: Keybindings } = await load<{
	KeybindingsManager: { create(agentDir: string): KeybindingsManager };
}>("./core/keybindings.js", { KeybindingsManager: "function" });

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
}>("./core/model-resolver.js", { defaultModelPerProvider: "object", findInitialModel: "function" });

/** pi's reader of `models.json`: what is wrong with the file, or nothing, also where there is none. */
export const { ModelConfig } = await load<{
	ModelConfig: { load(path: string): Promise<{ getError(): string | undefined }> };
}>("./core/model-config.js", { ModelConfig: "function" });

/** How pi's session picker reads what was typed into its search. */
export interface ParsedSearch {
	tokens: { kind: "fuzzy" | "phrase"; value: string }[];
	regex: RegExp | null;
	error?: string;
}

/** The search of pi's session picker: tokens, `"phrases"` and `re:` patterns over name, id, folder and messages. */
export const { parseSearchQuery, matchSession } = await load<{
	parseSearchQuery(query: string): ParsedSearch;
	matchSession(session: SessionInfo, parsed: ParsedSearch): { matches: boolean; score: number };
}>("./modes/interactive/components/session-selector-search.js", {
	parseSearchQuery: "function",
	matchSession: "function",
});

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
}>("./utils/changelog.js", {
	parseChangelog: "function",
	getNewEntries: "function",
	normalizeChangelogLinks: "function",
});

/** The lock every pi process writes its settings files under. */
export const { FileSettingsStorage } = await load<{
	FileSettingsStorage: new (
		cwd: string,
		agentDir: string,
	) => { withLock(scope: "global" | "project", change: (current: string | undefined) => string | undefined): void };
}>("./core/settings-manager.js", { FileSettingsStorage: "function" });

const { applyHttpProxySettings, configureHttpDispatcher } = await load<{
	applyHttpProxySettings(httpProxy: string | undefined): void;
	configureHttpDispatcher(timeoutMs?: number): void;
}>("./core/http-dispatcher.js", { applyHttpProxySettings: "function", configureHttpDispatcher: "function" });

/**
 * Have every request this process makes go as pi's `httpProxy` and `httpIdleTimeoutMs` settings say, the way pi's own
 * entry points do it as they start.
 */
export function applyHttpSettings(settings: SettingsManager): void {
	applyHttpProxySettings(settings.getGlobalSettings().httpProxy);
	configureHttpDispatcher(settings.getHttpIdleTimeoutMs());
}

/** pi's reader and writer of `mcp.json`, as its MCP extension and its `/mcp` use them. */
export const { loadMcpConfig, updateMcpServerConfig, getMcpToolExposure } = await load<{
	loadMcpConfig(options: { agentDir: string; cwd: string; projectTrusted: boolean }): LoadedMcpConfig;
	updateMcpServerConfig(
		path: string,
		name: string,
		patch: { enabled?: boolean; exposure?: McpExposure },
		options: { override: boolean },
	): void;
	getMcpToolExposure(config: McpServerEntry["config"], tool: string): McpExposure;
}>("./extensions/mcp/config.js", {
	loadMcpConfig: "function",
	updateMcpServerConfig: "function",
	getMcpToolExposure: "function",
});

/** What is read of one of pi's connections to an MCP server. */
export interface McpConnection {
	entry: McpServerEntry;
	state: "connecting" | "connected" | "disconnected" | "needs-auth" | "failed" | "closed";
	error: string | undefined;
	tools: { name: string; description?: string }[];
	oauthUrl: string | undefined;
	/** Runs on every change of the connection's state. */
	changed(): void;
}

/** The class of pi's MCP connections, and the transports pi makes for them where a host makes none of its own. */
export const { McpServerConnection, createDefaultTransport } = await load<{
	McpServerConnection: { prototype: McpConnection };
	createDefaultTransport: McpTransportFactory;
}>("./extensions/mcp/runtime.js", { McpServerConnection: "function", createDefaultTransport: "function" });
if (typeof McpServerConnection.prototype.changed !== "function") throw changed("McpServerConnection.changed");

/** Writes the session's current branch, its system prompt and its tools, as Radius shows a shared session. */
export const { exportSessionForShare } = await load<{
	exportSessionForShare(path: string, session: AgentSession): void;
}>("./modes/interactive/session-share.js", { exportSessionForShare: "function" });

/** The key or token in a provider's sign-in, also where it is kept as a header. */
export const { getAuthCredential } = await load<{
	getAuthCredential(auth: AuthResult | undefined): string | undefined;
}>("./cli/auth-command.js", { getAuthCredential: "function" });

/** How pi opens an address in the person's browser. */
export const { openBrowser } = await load<{ openBrowser(target: string): void }>("./utils/open-browser.js", {
	openBrowser: "function",
});

/**
 * pi's process-wide theme, which `initTheme` fills, and the rest of what its terminal does with the `theme` setting.
 * Node gives this import and the package's the same module.
 */
export const { resolveThemeSetting, setRegisteredThemes, theme } = await load<{
	resolveThemeSetting(setting: string | undefined, terminal: "dark" | "light"): string | undefined;
	setRegisteredThemes(themes: Theme[]): void;
	theme: Theme;
}>("./modes/interactive/theme/theme.js", {
	resolveThemeSetting: "function",
	setRegisteredThemes: "function",
	theme: "object",
});

/**
 * Where pi keeps the messages of one of its two queues, private in its session. A queued message is in two places:
 * its text in the session's list, which is what a page sees, and the message itself, pictures included, in the agent's.
 */
export function queuedIn(
	session: AgentSession,
	kind: "steering" | "followUp",
): { texts: string[]; messages: AgentMessage[] } {
	const inside = session as unknown as Record<string, unknown> & {
		agent: Record<string, { messages?: unknown } | undefined>;
	};
	const texts = inside[`_${kind}Messages`];
	const messages = inside.agent[`${kind}Queue`]?.messages;
	if (!Array.isArray(texts) || !Array.isArray(messages)) throw changed(`${kind} queue in its session`);
	return { texts, messages };
}
