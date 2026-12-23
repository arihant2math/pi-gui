// Builders for the fixtures: a session at rest, entries in a chain, messages as pi writes them, events in order.

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type {
	AssistantMessage,
	ImageContent,
	SystemMessage,
	TextContent,
	ThinkingContent,
	ToolCall,
	ToolResultMessage,
	Usage,
	UserMessage,
} from "@earendil-works/pi-ai";
import type { SessionStats } from "@earendil-works/pi-coding-agent";
import type {
	Activity,
	ModelRef,
	SessionEntry,
	SessionEvent,
	SessionSnapshot,
	SessionState,
	WireAgentEvent,
	WireAssistantEvent,
} from "../../../protocol/session.ts";

/** The folder every fixture's session works in. */
const CWD = "/Users/sam/code/webshop";

/** When the fixtures' sessions begin. */
const START = Date.UTC(2026, 11, 14, 17, 30);

/** The model the fixtures' sessions use. */
export const MODEL: ModelRef = {
	provider: "anthropic",
	id: "claude-opus-5-5",
	name: "Claude Opus 5.5",
	reasoning: true,
	images: true,
	contextWindow: 200_000,
};

/** A second model, for a session that changes its model. */
export const OTHER_MODEL: ModelRef = {
	provider: "openai-codex",
	id: "gpt-6.2-astra",
	name: "GPT-6.2 Astra",
	reasoning: true,
	images: true,
	contextWindow: 400_000,
};

type Part = AssistantMessage["content"][number];

const LOADED = Date.now();

/** The time `seconds` before the page loaded, for a run that is still going: what counts its time counts from it. */
export function ago(seconds: number): number {
	return LOADED - seconds * 1000;
}

/** A clock for a fixture's timestamps: each call moves it on by `seconds` and gives the time in milliseconds. */
export function clock(start = START): (seconds: number) => number {
	let now = start;
	return (seconds) => {
		now += seconds * 1000;
		return now;
	};
}

/** What a request used, priced as the fixtures' model is. */
export function usage(input: number, output: number, cacheRead = 0, cacheWrite = 0): Usage {
	const cost = {
		input: (input * 4) / 1e6,
		output: (output * 20) / 1e6,
		cacheRead: (cacheRead * 0.2) / 1e6,
		cacheWrite: (cacheWrite * 5) / 1e6,
	};
	return {
		input,
		output,
		cacheRead,
		cacheWrite,
		totalTokens: input + output + cacheRead + cacheWrite,
		cost: { ...cost, total: cost.input + cost.output + cost.cacheRead + cost.cacheWrite },
	};
}

/** A message of the person's, with any pictures after its text. */
export function user(at: number, text: string, images: ImageContent[] = []): UserMessage {
	return { role: "user", content: [{ type: "text", text }, ...images], timestamp: at };
}

/** The system message a session's first request records. */
export function system(at: number): SystemMessage {
	return {
		role: "system",
		content: "You are a coding assistant running inside pi. Help with reading, running and changing code.",
		timestamp: at,
	};
}

/** A text part of an answer. */
export function text(words: string): TextContent {
	return { type: "text", text: words };
}

/** A thinking part of an answer. */
export function thinking(words: string): ThinkingContent {
	return { type: "thinking", thinking: words };
}

/** A tool call part of an answer. */
export function toolCall(id: string, name: string, args: ToolCall["arguments"]): ToolCall {
	return { type: "toolCall", id, name, arguments: args };
}

/** A tool call id in the shape of the fixtures' provider's: the same for the same `seed`. */
export function callId(seed: string): string {
	const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz123456789";
	let hash = 0x811c9dc5;
	for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
	let id = "toolu_01";
	for (let n = 0; n < 22; n++) {
		hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
		id += letters[hash % letters.length];
	}
	return id;
}

function lengthOf(part: Part): number {
	if (part.type === "text") return part.text.length;
	if (part.type === "thinking") return part.thinking.length;
	return JSON.stringify(part.arguments).length;
}

/** An answer begun at `at`. It stopped for its calls when it has any, and took a time that fits its length. */
export function assistant(at: number, content: Part[], patch: Partial<AssistantMessage> = {}): AssistantMessage {
	const output = Math.ceil(content.reduce((sum, part) => sum + lengthOf(part), 0) / 4);
	return {
		role: "assistant",
		content,
		api: "anthropic-messages",
		provider: MODEL.provider,
		model: MODEL.id,
		providerThinkingLevel: "high",
		usage: usage(6, output, 18_240, 310),
		stopReason: content.some((part) => part.type === "toolCall") ? "toolUse" : "stop",
		timestamp: at,
		durationMs: 900 + output * 14,
		thinkingLevel: "high",
		...patch,
	};
}

/** What `call` gave, come at `at`. */
export function toolResult(
	at: number,
	call: ToolCall,
	content: string | (TextContent | ImageContent)[],
	patch: Partial<ToolResultMessage> = {},
): ToolResultMessage {
	return {
		role: "toolResult",
		toolCallId: call.id,
		toolName: call.name,
		content: typeof content === "string" ? [{ type: "text", text: content }] : content,
		isError: false,
		durationMs: 24,
		timestamp: at,
		...patch,
	};
}

/** A picture that carries its own data; `url` is a whole `data:` URL. */
export function image(url: string): ImageContent {
	return { type: "image", mimeType: url.slice(5, url.indexOf(";")), data: url.slice(url.indexOf(",") + 1) };
}

type Body = {
	[K in SessionEntry["type"]]: Omit<Extract<SessionEntry, { type: K }>, "id" | "parentId" | "timestamp">;
}[SessionEntry["type"]];

/** What becomes an entry: a message, or another entry's own fields with its time. */
export type Item = AgentMessage | (Body & { at: number });

/** The id pi would give the `index`-th entry: eight hex digits. */
function entryId(index: number): string {
	return (Math.imul(index + 1, 0x9e3779b1) >>> 0).toString(16).padStart(8, "0");
}

/** `items` as entries chained after `before`; a message stands for its message entry. */
export function chain(before: readonly SessionEntry[], ...items: Item[]): SessionEntry[] {
	return items.map((item, offset) => {
		const index = before.length + offset;
		const parentId = offset === 0 ? (before.at(-1)?.id ?? null) : entryId(index - 1);
		if ("role" in item) {
			const ended = item.timestamp + (item.role === "assistant" ? (item.durationMs ?? 0) : 0);
			const timestamp = new Date(ended).toISOString();
			return { type: "message", id: entryId(index), parentId, timestamp, message: item };
		}
		const { at, ...body } = item;
		return { ...body, id: entryId(index), parentId, timestamp: new Date(at).toISOString() } as SessionEntry;
	});
}

/** `items` as the entries of a session: the model and thinking level every session starts with, then the chain. */
export function entries(...items: Item[]): SessionEntry[] {
	return chain(
		[],
		{ at: START - 400, type: "model_change", provider: MODEL.provider, modelId: MODEL.id },
		{ at: START - 400, type: "thinking_level_change", thinkingLevel: "high" },
		...items,
	);
}

/** What pi's `getSessionStats` counts for `entries`, with the context the last answer filled. */
function statsOf(entries: readonly SessionEntry[], sessionId: string, file: string | undefined): SessionStats {
	const stats: SessionStats = {
		sessionFile: file,
		sessionId,
		userMessages: 0,
		assistantMessages: 0,
		toolCalls: 0,
		toolResults: 0,
		totalMessages: 0,
		tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		cost: 0,
		contextUsage: { tokens: null, contextWindow: MODEL.contextWindow, percent: null },
	};
	for (const entry of entries) {
		if (entry.type !== "message") continue;
		stats.totalMessages++;
		const message = entry.message;
		if (message.role === "user") stats.userMessages++;
		else if (message.role === "toolResult") stats.toolResults++;
		else if (message.role === "assistant") {
			stats.assistantMessages++;
			stats.toolCalls += message.content.filter((part) => part.type === "toolCall").length;
			stats.tokens.input += message.usage.input;
			stats.tokens.output += message.usage.output;
			stats.tokens.cacheRead += message.usage.cacheRead;
			stats.tokens.cacheWrite += message.usage.cacheWrite;
			stats.cost += message.usage.cost.total;
			const tokens = message.usage.totalTokens;
			stats.contextUsage = {
				tokens,
				contextWindow: MODEL.contextWindow,
				percent: (tokens / MODEL.contextWindow) * 100,
			};
		}
	}
	const { input, output, cacheRead, cacheWrite } = stats.tokens;
	stats.tokens.total = input + output + cacheRead + cacheWrite;
	return stats;
}

/** An activity with `patch` set and the rest at rest. */
export function activity(patch: Partial<Activity>): Activity {
	return { running: false, compacting: undefined, summarizingBranch: false, retry: undefined, bash: false, ...patch };
}

function restingState(stats: SessionStats): SessionState {
	return {
		name: undefined,
		model: MODEL,
		routedModel: undefined,
		thinkingLevel: "high",
		thinkingLevels: ["off", "minimal", "low", "medium", "high", "xhigh"],
		scopedModels: [],
		activity: activity({}),
		queue: { steering: [], followUp: [] },
		steeringMode: "one-at-a-time",
		followUpMode: "one-at-a-time",
		autoCompaction: true,
		autoRetry: true,
		stats,
		gitBranch: "main",
		tools: ["read", "bash", "edit", "write", "codemode"].map((name) => ({
			name,
			description: "",
			active: true,
			source: "built in",
		})),
		commands: [
			{
				name: "review",
				description: "Review the changes on this branch",
				kind: "prompt",
				argumentHint: "[focus]",
				source: "user",
			},
			{
				name: "skill:release",
				description: "Cut a release of the shop",
				kind: "skill",
				argumentHint: undefined,
				source: "project",
			},
		],
		shortcuts: [],
		ui: {
			statuses: {},
			widgets: [],
			title: undefined,
			workingMessage: undefined,
			workingVisible: true,
			hiddenThinkingLabel: undefined,
		},
		serviceTier: { options: [], selected: "", served: undefined },
		speed: { live: undefined, last: undefined },
		kernel: { running: false, tasks: [] },
		subagents: [],
		side: { mode: "contextual", busy: false },
		canvases: [],
		diagnostics: [],
		projectTrusted: true,
		mcp: { servers: [], userFile: "", projectFile: undefined, errors: [] },
	};
}

/** A session id for the fixture `name`, in the shape of pi's. */
function sessionIdOf(name: string): string {
	let hash = 0x811c9dc5;
	for (const char of name) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
	const hex = hash.toString(16).padStart(8, "0");
	return `01a2b9c4-${hex.slice(0, 4)}-7${hex.slice(4, 7)}-8a1b-${hex}${hex.slice(0, 4)}`;
}

/**
 * The snapshot of fixture `name`'s live session holding `entries`, its leaf the last one. Its state is at rest with
 * the stats of its entries, then `state`; `patch` changes the snapshot itself.
 */
export function snapshot(
	name: string,
	entries: SessionEntry[],
	state: Partial<SessionState> = {},
	patch: Partial<SessionSnapshot> = {},
): SessionSnapshot {
	const sessionId = sessionIdOf(name);
	const first = entries[0]?.timestamp;
	const started = new Date((first === undefined ? START : Date.parse(first)) - 300).toISOString();
	// pi writes a session's file with its first answer.
	const file = entries.some((entry) => entry.type === "message")
		? `/Users/sam/.pi/agent/sessions/--Users-sam-code-webshop--/${started.replace(/[:.]/g, "-")}_${sessionId}.jsonl`
		: undefined;
	return {
		sessionId,
		conversation: "main",
		file,
		cwd: CWD,
		header: { type: "session", version: 3, id: sessionId, timestamp: started, cwd: CWD },
		entries,
		leafId: entries.at(-1)?.id ?? null,
		state: { ...restingState(statsOf(entries, sessionId, file)), ...state },
		streaming: undefined,
		toolCalls: [],
		requests: [],
		seq: 40,
		live: true,
		...patch,
	};
}

/** What follows `snapshot`, numbered after it: agent events, and patches of the state. */
export function events(
	snapshot: SessionSnapshot,
	...items: (WireAgentEvent | Partial<SessionState>)[]
): SessionEvent[] {
	return items.map((item, index) => {
		const base = { conversation: snapshot.conversation, seq: snapshot.seq + 1 + index };
		return "type" in item
			? { ...base, type: "agent", event: item }
			: { ...base, type: "state", patch: item, cleared: [] };
	});
}

/** The event that announces `entry`. */
export function appended(entry: SessionEntry): WireAgentEvent {
	return { type: "entry_appended", entry };
}

function pieces(words: string, size: number): string[] {
	const out: string[] = [];
	for (let at = 0; at < words.length; at += size) out.push(words.slice(at, at + size));
	return out;
}

/**
 * The events of `message` being written, as pi sends them: its start, each part begun, grown in pieces and ended,
 * then its end. With `cut`, the events stop in the middle of the last part: nothing ends.
 */
export function written(message: AssistantMessage, cut?: { keep: number }): WireAgentEvent[] {
	const { durationMs: _, responseId: __, ...begun } = message;
	const out: WireAgentEvent[] = [
		{ type: "message_start", message: { ...begun, content: [], stopReason: "pending", usage: usage(0, 0) } },
	];
	let chars = 0;
	const update = (delta: WireAssistantEvent) => {
		const { input, cacheRead, cacheWrite } = message.usage;
		out.push({
			type: "message_update",
			usage: usage(input, Math.ceil(chars / 4), cacheRead, cacheWrite),
			assistantMessageEvent: delta,
		});
	};
	for (const [contentIndex, part] of message.content.entries()) {
		const last = cut !== undefined && contentIndex === message.content.length - 1;
		if (part.type === "toolCall") {
			update({ type: "toolcall_start", contentIndex, id: part.id, toolName: part.name });
			for (const delta of pieces(JSON.stringify(part.arguments), 28)) {
				chars += delta.length;
				update({ type: "toolcall_delta", contentIndex, delta });
			}
			update({ type: "toolcall_end", contentIndex, toolCall: part });
			continue;
		}
		const kind = part.type;
		const whole = part.type === "text" ? part.text : part.thinking;
		update({ type: `${kind}_start`, contentIndex });
		for (const delta of pieces(last ? whole.slice(0, cut.keep) : whole, 36)) {
			chars += delta.length;
			update({ type: `${kind}_delta`, contentIndex, delta });
		}
		if (last) return out;
		update({ type: `${kind}_end`, contentIndex, content: whole });
	}
	out.push({ type: "message_end", message });
	return out;
}
