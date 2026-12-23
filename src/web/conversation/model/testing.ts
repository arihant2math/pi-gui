// Small hand-written inputs for the model's tests: a session's state, entries in a chain, messages.

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, ToolResultMessage, Usage, UserMessage } from "@earendil-works/pi-ai";
import type {
	SessionEntry,
	SessionEvent,
	SessionSnapshot,
	SessionState,
	WireAgentEvent,
	WireAssistantEvent,
} from "../../../protocol/session.ts";

const NO_USAGE: Usage = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

/** The state of a session at rest with nothing set. */
export function restingState(): SessionState {
	return {
		name: undefined,
		model: undefined,
		routedModel: undefined,
		thinkingLevel: "off",
		thinkingLevels: ["off"],
		scopedModels: [],
		activity: { running: false, compacting: undefined, summarizingBranch: false, retry: undefined, bash: false },
		queue: { steering: [], followUp: [] },
		steeringMode: "one-at-a-time",
		followUpMode: "one-at-a-time",
		autoCompaction: true,
		autoRetry: true,
		stats: {
			sessionFile: undefined,
			sessionId: "s",
			userMessages: 0,
			assistantMessages: 0,
			toolCalls: 0,
			toolResults: 0,
			totalMessages: 0,
			tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			cost: 0,
		},
		gitBranch: undefined,
		tools: [],
		commands: [],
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
		side: { mode: "contextual", exchanges: 0, busy: false },
		canvases: [],
		diagnostics: [],
		projectTrusted: true,
		mcp: { servers: [], userFile: "", projectFile: undefined, errors: [] },
	};
}

/** A snapshot of `entries` with the last one as its leaf. */
export function snapshotOf(entries: SessionEntry[], patch: Partial<SessionSnapshot> = {}): SessionSnapshot {
	return {
		sessionId: "s",
		conversation: "main",
		file: undefined,
		cwd: "/work",
		header: undefined,
		entries,
		leafId: entries.at(-1)?.id ?? null,
		state: restingState(),
		streaming: undefined,
		toolCalls: [],
		requests: [],
		seq: 0,
		live: true,
		...patch,
	};
}

/** A message of the person's written at `at`. */
export function user(at: number, text: string): UserMessage {
	return { role: "user", content: text, timestamp: at };
}

/** An answer begun at `at` with `content`. It stopped for its calls when it has any. */
export function assistant(
	at: number,
	content: AssistantMessage["content"],
	patch: Partial<AssistantMessage> = {},
): AssistantMessage {
	return {
		role: "assistant",
		content,
		api: "faux",
		provider: "faux",
		model: "faux-1",
		usage: NO_USAGE,
		stopReason: content.some((part) => part.type === "toolCall") ? "toolUse" : "stop",
		timestamp: at,
		...patch,
	};
}

/** The result of call `id`, come at `at`. */
export function toolResult(
	at: number,
	id: string,
	text: string,
	patch: Partial<ToolResultMessage> = {},
): ToolResultMessage {
	return {
		role: "toolResult",
		toolCallId: id,
		toolName: "bash",
		content: [{ type: "text", text }],
		isError: false,
		timestamp: at,
		...patch,
	};
}

/** A tool call part. */
export function call(
	id: string,
	name: string,
	args: Record<string, unknown> = {},
): AssistantMessage["content"][number] {
	return { type: "toolCall", id, name, arguments: args as never };
}

type Loose = {
	[K in SessionEntry["type"]]: Omit<Extract<SessionEntry, { type: K }>, "id" | "parentId" | "timestamp">;
}[SessionEntry["type"]];

/** Entries in one chain from `items`, ids `e1`, `e2`, …; a message stands for its message entry. */
export function chain(...items: (AgentMessage | Loose)[]): SessionEntry[] {
	return items.map((item, index) => {
		const base = {
			id: `e${index + 1}`,
			parentId: index === 0 ? null : `e${index}`,
			timestamp: "2026-01-01T00:00:00.000Z",
		};
		return ("role" in item ? { ...base, type: "message", message: item } : { ...base, ...item }) as SessionEntry;
	});
}

/** A `message_update` of `delta`, as the wire carries it. */
export function update(delta: WireAssistantEvent): WireAgentEvent {
	return { type: "message_update", usage: NO_USAGE, assistantMessageEvent: delta };
}

/** Agent events as session events of the main conversation, numbered from `from`. */
export function agentEvents(from: number, ...events: WireAgentEvent[]): SessionEvent[] {
	return events.map((event, index) => ({ conversation: "main", seq: from + index, type: "agent", event }));
}
