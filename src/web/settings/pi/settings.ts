// pi's settings as the General section lists them: pi's `/settings` items that mean something outside a terminal, and
// the settings its submenus and `settings.json` hold beside them (compaction, branch summaries, retries, the shell).
// Each is one entry: its key in `settings.json`, pi's label, the control it takes, and pi's default (pi 1.10.0,
// `core/settings-defaults.js`). The order here is the order shown.

import { messages } from "./messages.ts";

/** A setting's value in `settings.json`. */
export type Value = string | number | boolean;

/** One value a setting can take, and how it reads. */
export interface Option {
	value: Value;
	label: string;
}

/** What a number is typed in, where it isn't the file's own: seconds for milliseconds. */
export interface Unit {
	/** Beside the number in its field: "s". */
	label: string;
	/** In a sentence: "seconds". */
	name: string;
	/** How many of the file's number make one. */
	size: number;
}

/** How a setting is changed: turned, picked from its values, or typed. */
export type Control =
	| { kind: "switch" }
	| { kind: "choice"; options: readonly Option[] }
	| { kind: "number"; min: number; max?: number; unit?: Unit }
	| { kind: "text" };

/** One of pi's settings. */
export interface Setting {
	/** Its place in `settings.json`, a path with dots. */
	key: string;
	group: string;
	label: string;
	/** One line, only where the label doesn't say it. */
	description?: string;
	control: Control;
	/** What pi takes when no file sets it; none for a text pi leaves unset. */
	fallback: Value | undefined;
	/** pi reads it from the person's file only. */
	globalOnly?: true;
	/** Reads a value pi also accepts in another form as the one listed. */
	normalize?: (raw: unknown) => unknown;
}

const { groups } = messages;

const SWITCH = { kind: "switch" } as const;

const choice = (...options: [Value, string][]): Control => ({
	kind: "choice",
	options: options.map(([value, label]) => ({ value, label })),
});

/** A duration pi keeps in milliseconds, typed in seconds. */
const SECONDS: Control = { kind: "number", min: 0, unit: { label: "s", name: "seconds", size: 1000 } };

const QUEUE = choice(["one-at-a-time", "One at a time"], ["all", "All at once"]);

/** Every setting listed, in the order shown. */
export const SETTINGS: readonly Setting[] = [
	{
		key: "steeringMode",
		group: groups.conversation,
		label: "Steering mode",
		description: "How messages you send while the agent works reach it.",
		control: QUEUE,
		fallback: "one-at-a-time",
	},
	{
		key: "followUpMode",
		group: groups.conversation,
		label: "Follow-up mode",
		description: "How messages queued for when the agent stops reach it.",
		control: QUEUE,
		fallback: "one-at-a-time",
	},
	{
		key: "doubleEscapeAction",
		group: groups.conversation,
		label: "Double-escape action",
		description: "What pressing Escape twice in an empty message does.",
		control: choice(["tree", "Tree"], ["fork", "Fork"], ["none", "Nothing"]),
		fallback: "tree",
	},
	{
		key: "enableSkillCommands",
		group: groups.conversation,
		label: "Skill commands",
		description: "Offer each skill as a /skill:name command.",
		control: SWITCH,
		fallback: true,
	},

	{
		key: "compaction.enabled",
		group: groups.context,
		label: "Auto-compact",
		control: SWITCH,
		fallback: true,
	},
	{
		key: "compaction.reserveTokens",
		group: groups.context,
		label: "Reserve tokens",
		description: "Compaction starts when fewer tokens than this are free.",
		control: { kind: "number", min: 0 },
		fallback: 16384,
	},
	{
		key: "compaction.keepRecentTokens",
		group: groups.context,
		label: "Keep recent tokens",
		description: "How much of the latest context stays as it is.",
		control: { kind: "number", min: 0 },
		fallback: 20000,
	},

	{
		key: "treeFilterMode",
		group: groups.tree,
		label: "Tree filter mode",
		description: "The filter the session tree opens with.",
		control: choice(
			["default", "Default"],
			["no-tools", "No tools"],
			["user-only", "Your messages only"],
			["labeled-only", "Labeled only"],
			["all", "All"],
		),
		fallback: "default",
	},
	{
		key: "branchSummary.skipPrompt",
		group: groups.tree,
		label: "Skip branch summaries",
		description: "Leave a branch without asking whether to summarize it.",
		control: SWITCH,
		fallback: false,
	},
	{
		key: "branchSummary.reserveTokens",
		group: groups.tree,
		label: "Branch summary reserve tokens",
		description: "Tokens kept free while a branch is summarized.",
		control: { kind: "number", min: 0 },
		fallback: 16384,
	},

	{
		key: "hideThinkingBlock",
		group: groups.thinking,
		label: "Hide thinking",
		description: "Show thinking on one line in the transcript.",
		control: SWITCH,
		fallback: false,
	},

	{
		key: "markdown.mermaid",
		group: groups.transcript,
		label: "Mermaid diagrams",
		control: choice(["off", "Never"], ["final", "When finished"], ["streaming", "While written"]),
		fallback: "streaming",
	},

	{
		key: "notices.cacheMisses",
		group: groups.notices,
		label: "Cache misses",
		description: "Say when a response pays again for a large part of the prompt cache.",
		control: SWITCH,
		fallback: false,
	},
	{
		key: "notices.cacheWarming",
		group: groups.notices,
		label: "Cache warming",
		description: "Show the cost of cache warming requests.",
		control: SWITCH,
		fallback: false,
	},
	{
		key: "notices.compactionCosts",
		group: groups.notices,
		label: "Compaction costs",
		description: "Show the cost of compactions and branch summaries.",
		control: SWITCH,
		fallback: false,
	},
	{
		key: "notices.reasoningDrops",
		group: groups.notices,
		label: "Reasoning drops",
		description: "Say when a provider drops reasoning from a request.",
		control: SWITCH,
		fallback: false,
	},
	{
		key: "warnings.anthropicExtraUsage",
		group: groups.notices,
		label: "Anthropic extra usage",
		description: "Warn when an Anthropic subscription may use paid extra usage.",
		control: SWITCH,
		fallback: true,
	},

	{
		key: "images.autoResize",
		group: groups.images,
		label: "Auto-resize images",
		description: "Shrink large images to 2000 by 2000 pixels before they are sent.",
		control: SWITCH,
		fallback: true,
	},
	{
		key: "images.blockImages",
		group: groups.images,
		label: "Block images",
		description: "Never send images to a model.",
		control: SWITCH,
		fallback: false,
	},

	{
		key: "transport",
		group: groups.requests,
		label: "Transport",
		description: "For providers that offer more than one.",
		control: choice(
			["auto", "Auto"],
			["sse", "SSE"],
			["websocket", "WebSocket"],
			["websocket-cached", "WebSocket, cached"],
		),
		fallback: "auto",
	},
	{
		key: "httpIdleTimeoutMs",
		group: groups.requests,
		label: "HTTP idle timeout",
		description: "The longest wait for a response's next part. Turn it off for local models that pause longer.",
		control: choice([30_000, "30 sec"], [60_000, "1 min"], [120_000, "2 min"], [300_000, "5 min"], [0, "Off"]),
		fallback: 300_000,
		normalize: (raw) => (raw === "disabled" ? 0 : raw),
	},
	{
		key: "cacheWarming",
		group: groups.requests,
		label: "Cache warming",
		description: "Keeps a provider's prompt cache warm.",
		control: choice(["off", "Off"], ["streaming", "During runs"], ["idle", "Between runs too"]),
		fallback: "idle",
		globalOnly: true,
	},

	{
		key: "retry.enabled",
		group: groups.retries,
		label: "Auto-retry",
		description: "Try again when a request fails for a passing reason.",
		control: SWITCH,
		fallback: true,
	},
	{
		key: "retry.maxRetries",
		group: groups.retries,
		label: "Attempts",
		control: { kind: "number", min: 0 },
		fallback: 3,
	},
	{
		key: "retry.baseDelayMs",
		group: groups.retries,
		label: "First delay",
		description: "Each further attempt waits twice as long.",
		control: SECONDS,
		fallback: 2000,
	},
	{
		key: "retry.maxAgentDelayMs",
		group: groups.retries,
		label: "Longest delay",
		control: SECONDS,
		fallback: 60_000,
	},
	{
		key: "retry.provider.maxRetries",
		group: groups.retries,
		label: "Provider attempts",
		description: "Retries inside one request. Above 0, a usage limit takes longer to show.",
		control: { kind: "number", min: 0 },
		fallback: 0,
	},
	{
		key: "retry.provider.maxRetryDelayMs",
		group: groups.retries,
		label: "Longest provider delay",
		description: "The longest wait a provider may ask for. 0 sets no limit.",
		control: SECONDS,
		fallback: 60_000,
	},

	{
		key: "shellPath",
		group: groups.shell,
		label: "Shell",
		description: "The shell commands run in. Empty uses the system's.",
		control: { kind: "text" },
		fallback: undefined,
	},
	{
		key: "shellCommandPrefix",
		group: groups.shell,
		label: "Command prefix",
		description: "Put before every shell command.",
		control: { kind: "text" },
		fallback: undefined,
	},

	{
		key: "defaultProjectTrust",
		group: groups.projects,
		label: "Default project trust",
		description: "Whether a project's own settings and resources load when you haven't decided for it.",
		control: choice(["ask", "Ask"], ["always", "Always trust"], ["never", "Never trust"]),
		fallback: "ask",
		globalOnly: true,
	},
	{
		key: "sessionShareDestination",
		group: groups.projects,
		label: "Session share destination",
		description: "Auto prefers Radius when signed in.",
		control: choice(["auto", "Auto"], ["gist", "GitHub gist"], ["radius", "Radius"]),
		fallback: "auto",
	},

	{
		key: "collapseChangelog",
		group: groups.updates,
		label: "Collapse changelog",
		description: "After an update, say only that Pi was updated.",
		control: SWITCH,
		fallback: false,
	},
];

/** The setting at `key`. */
export function settingAt(key: string): Setting | undefined {
	return SETTINGS.find((setting) => setting.key === key);
}
