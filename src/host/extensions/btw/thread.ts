// The side chat's thread as pi-btw (npm `pi-btw`, MIT, Dan Bachelder) keeps and words it. Its custom entries in the
// main session's file, the messages a side session is seeded with, and the message a hand-over sends are that
// extension's, unchanged but for the results `withOpenCalls` adds, so a thread started with `/btw` in a terminal goes on
// here and the other way round.

import type { AgentMessage, ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { Api, AssistantMessage, Model, ToolCall, ToolResultMessage, Usage } from "@earendil-works/pi-ai";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import type { SideMode } from "../../../protocol/session.ts";

/** One finished exchange of the thread. */
export const ENTRY = "btw-thread-entry";
/** The thread starts over from here, in the mode named. */
export const RESET = "btw-thread-reset";
/** The side chat's own model was set or cleared. */
export const MODEL_OVERRIDE = "btw-model-override";
/** The side chat's own thinking level was set or cleared. */
export const THINKING_OVERRIDE = "btw-thinking-override";
/** A side exchange pi-btw saved into the main transcript; it is shown, and never sent to a model. */
export const NOTE = "btw-note";

/** The data of an `ENTRY`. */
export interface Exchange {
	question: string;
	thinking: string;
	answer: string;
	provider: string;
	model: string;
	api: string;
	thinkingLevel: ThinkingLevel;
	timestamp: number;
	usage?: Usage;
	/** Where the side session's tools worked: `local:<folder>` here, always. */
	workspaceIdentity?: string;
}

/** The data of a `RESET`. */
export interface Reset {
	timestamp: number;
	mode?: SideMode;
}

/** The data of a `MODEL_OVERRIDE`. */
export type ModelOverride =
	| { timestamp: number; action: "set"; provider: string; id: string; api: string }
	| { timestamp: number; action: "clear" };

/** The data of a `THINKING_OVERRIDE`. */
export type ThinkingOverride =
	| { timestamp: number; action: "set"; thinkingLevel: ThinkingLevel }
	| { timestamp: number; action: "clear" };

/** What a branch of the main session says about the side chat. */
export interface Restored {
	mode: SideMode;
	/** The exchanges since the last reset, each with the id of its entry. */
	thread: { id: string; exchange: Exchange }[];
	model: { provider: string; id: string } | undefined;
	thinkingLevel: ThinkingLevel | undefined;
}

const MODES: readonly unknown[] = ["contextual", "tangent", "readonly"] satisfies SideMode[];

/** The side chat as `branch` left it: the thread after its last reset, and the last word on each override. */
export function restore(branch: readonly SessionEntry[]): Restored {
	const restored: Restored = { mode: "contextual", thread: [], model: undefined, thinkingLevel: undefined };
	for (const entry of branch) {
		if (entry.type !== "custom") continue;
		// Written by another program, or by hand: nothing about the data is taken for granted.
		const data = (entry.data ?? {}) as Record<string, unknown>;
		switch (entry.customType) {
			case RESET:
				restored.thread = [];
				restored.mode = MODES.includes(data.mode) ? (data.mode as SideMode) : "contextual";
				break;
			case ENTRY:
				if (typeof data.question === "string" && data.question && typeof data.answer === "string" && data.answer)
					restored.thread.push({ id: entry.id, exchange: data as unknown as Exchange });
				break;
			case MODEL_OVERRIDE:
				if (data.action === "clear") restored.model = undefined;
				else if (data.action === "set" && typeof data.provider === "string" && typeof data.id === "string")
					restored.model = { provider: data.provider, id: data.id };
				break;
			case THINKING_OVERRIDE:
				if (data.action === "clear") restored.thinkingLevel = undefined;
				else if (data.action === "set") restored.thinkingLevel = data.thinkingLevel as ThinkingLevel;
				break;
		}
	}
	return restored;
}

const CONTINUE_QUESTION = "[The following is a separate side conversation. Continue this thread.]";
const CONTINUE_ANSWER = "Understood, continuing our side conversation.";

const NO_USAGE: Usage = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

function said(text: string, from: { provider: string; model: string; api: string }, usage: Usage, at: number) {
	return {
		role: "assistant",
		content: [{ type: "text", text }],
		provider: from.provider,
		model: from.model,
		api: from.api,
		usage,
		stopReason: "stop",
		timestamp: at,
	} satisfies AssistantMessage;
}

/** What the main conversation declared about its tools is not true of a side session. */
function withoutToolDeclarations(message: AgentMessage): AgentMessage {
	if ((message as { role: string }).role !== "system") return message;
	const {
		toolsAdded: _,
		toolsRemoved: __,
		...rest
	} = message as AgentMessage & {
		toolsAdded?: unknown;
		toolsRemoved?: unknown;
	};
	return rest as AgentMessage;
}

/** Whether a message is a note pi-btw saved into the main transcript. */
export function isNote(message: AgentMessage): boolean {
	return message.role === "custom" && message.customType === NOTE;
}

/** What a side session reads as a call's result: the result, or how the call stands while it has none. */
export function resultOf(
	{ id, name }: Pick<ToolCall, "id" | "name">,
	result: string | Pick<ToolResultMessage, "content" | "details" | "isError">,
): ToolResultMessage {
	const known =
		typeof result === "string" ? { content: [{ type: "text" as const, text: result }], isError: false } : result;
	return { role: "toolResult", toolCallId: id, toolName: name, ...known, timestamp: Date.now() };
}

/**
 * `context` with a result for every call going on at its end. pi writes a call's result down only when the call, or
 * all of those made with it, ended, and pi-ai tells a model that a call without one failed. `begun` has the results,
 * by call id, of the calls that began this turn.
 */
function withOpenCalls(
	context: readonly AgentMessage[],
	begun: ReadonlyMap<string, ToolResultMessage>,
): readonly AgentMessage[] {
	const at = context.findLastIndex((message) => message.role === "assistant");
	const calls = (context[at] as AssistantMessage | undefined)?.content.filter((part) => part.type === "toolCall");
	// Calls a run left open when it broke off are not going on.
	if (!calls?.some((call) => begun.has(call.id))) return context;
	const recorded = new Set(
		context.slice(at).flatMap((message) => (message.role === "toolResult" ? [message.toolCallId] : [])),
	);
	const open = calls
		.filter((call) => !recorded.has(call.id))
		.map(
			(call) =>
				begun.get(call.id) ?? resultOf(call, "[This call has not started yet. It waits for the calls before it.]"),
		);
	return context.toSpliced(at + 1 + recorded.size, 0, ...open);
}

/**
 * The messages a side session starts from: the main conversation's `context` (none for a tangent) with the calls it
 * has `begun`, then, where the thread has exchanges already, a marker and each of them as plain question and answer.
 * `threadStart` is where the side thread's own messages begin.
 */
export function seedMessages(
	context: readonly AgentMessage[],
	begun: ReadonlyMap<string, ToolResultMessage>,
	thread: readonly Exchange[],
	mode: SideMode,
	model: Model<Api>,
): { messages: AgentMessage[]; threadStart: number } {
	const messages =
		mode === "tangent"
			? []
			: withOpenCalls(context, begun)
					.filter((message) => !isNote(message))
					.map(withoutToolDeclarations);
	const threadStart = messages.length;
	if (thread.length > 0) {
		const now = Date.now();
		const from = { provider: model.provider, model: model.id, api: model.api };
		messages.push(
			{ role: "user", content: [{ type: "text", text: CONTINUE_QUESTION }], timestamp: now },
			said(CONTINUE_ANSWER, from, NO_USAGE, now),
		);
		for (const { question, answer, provider, model: id, api, usage, timestamp } of thread) {
			messages.push(
				{ role: "user", content: [{ type: "text", text: question }], timestamp },
				said(answer, { provider, model: id, api: api || model.api }, usage ?? NO_USAGE, timestamp),
			);
		}
	}
	return { messages, threadStart };
}

/** A question and its answer as a hand-over words them. */
export interface Turn {
	user: string;
	assistant: string;
}

function textOf(message: { content?: unknown }): string {
	const { content } = message;
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.flatMap((part) => (part?.type === "text" && typeof part.text === "string" ? [part.text] : []))
		.join("\n");
}

/** The text of an answer, and its thinking, as an `ENTRY` records them. */
export function answerOf(message: AssistantMessage): { answer: string; thinking: string } {
	const thinking = message.content.flatMap((part) => (part.type === "thinking" ? [part.thinking] : []));
	return { answer: textOf(message).trim() || "(No text response)", thinking: thinking.join("\n").trim() };
}

/**
 * The thread as a side session holds it: `messages` are the session's from where the thread starts. Every answer of a
 * question is joined into one; a question that was stopped or failed is left out.
 */
export function turnsOf(messages: readonly AgentMessage[]): Turn[] {
	const marked =
		messages[0]?.role === "user" &&
		textOf(messages[0]) === CONTINUE_QUESTION &&
		messages[1]?.role === "assistant" &&
		textOf(messages[1]) === CONTINUE_ANSWER;
	const turns: Turn[] = [];
	let user = "";
	let assistant = "";
	let left = false;
	const push = () => {
		if (!left && (user || assistant)) {
			turns.push({ user: user || "(No user prompt)", assistant: assistant || "(No assistant response)" });
		}
		user = "";
		assistant = "";
		left = false;
	};
	for (const message of marked ? messages.slice(2) : messages) {
		if (message.role === "user") {
			const text = textOf(message).trim();
			if (!text) continue;
			push();
			user = text;
		} else if (message.role === "assistant") {
			if (message.stopReason === "aborted" || message.stopReason === "error") {
				left = true;
				continue;
			}
			const text = textOf(message).trim();
			if (text) assistant = assistant ? `${assistant}\n\n${text}` : text;
		}
	}
	push();
	return turns;
}

/** The thread as its recorded exchanges tell it. */
export function turnsOfThread(thread: readonly Exchange[]): Turn[] {
	return thread.map(({ question, answer }) => ({ user: question, assistant: answer }));
}

/** A thread in the words a hand-over and a summary's prompt use. */
export function formatThread(turns: readonly Turn[]): string {
	return turns.map((turn) => `User: ${turn.user.trim()}\nAssistant: ${turn.assistant.trim()}`).join("\n\n---\n\n");
}

/** The message that hands a thread, or its summary, to the main conversation. */
export function handoffMessage(body: string, summary: boolean, instructions: string | undefined): string {
	const what = summary ? "a summary of a side conversation I had" : "a side conversation I had";
	if (instructions) return `Here is ${what}. ${instructions}\n\n${body}`;
	return summary ? `Here is ${what}:\n\n${body}` : `Here is ${what} for additional context:\n\n${body}`;
}

/** The entries a restored exchange shows as: the question, then the answer with its thinking. */
export function shownEntries(id: string, exchange: Exchange, parentId: string | null): SessionEntry[] {
	const timestamp = new Date(exchange.timestamp).toISOString();
	const { question, thinking, answer, provider, model, api, usage } = exchange;
	const answered = said(answer, { provider, model, api }, usage ?? NO_USAGE, exchange.timestamp);
	return [
		{
			type: "message",
			id: `${id}-question`,
			parentId,
			timestamp,
			message: { role: "user", content: [{ type: "text", text: question }], timestamp: exchange.timestamp },
		},
		{
			type: "message",
			id: `${id}-answer`,
			parentId: `${id}-question`,
			timestamp,
			message: thinking ? { ...answered, content: [{ type: "thinking", thinking }, ...answered.content] } : answered,
		},
	];
}
