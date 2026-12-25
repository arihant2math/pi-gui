// Moves a conversation's state on by one event. Pure: the same state and event give the same state.

import type { AssistantMessage, ToolCall } from "@earendil-works/pi-ai";
import type {
	Activity,
	SessionEntry,
	SessionEvent,
	SessionState,
	WireAgentEvent,
	WireAssistantEvent,
} from "../../../protocol/session.ts";
import { parsePartialJson } from "./partial-json.ts";
import { type ConversationState, createConversation, type ToolRun } from "./state.ts";

/** `state` after `event`. Events of another conversation, and those the state already has, change nothing. */
export function applyEvent(state: ConversationState, event: SessionEvent): ConversationState {
	if (event.conversation !== state.conversation || event.seq <= state.seq) return state;
	const next = { ...state, seq: event.seq };
	switch (event.type) {
		case "agent":
			return applyAgentEvent(next, event.event);
		case "state":
			return withSession(next, event.patch, event.cleared);
		case "snapshot":
			return {
				...createConversation(event.snapshot),
				seq: Math.max(event.seq, event.snapshot.seq),
				editor: state.editor,
			};
		case "ui_request":
			return { ...next, requests: [...state.requests, event.request] };
		case "ui_dismiss":
			return { ...next, requests: state.requests.filter((request) => request.id !== event.id) };
		case "editor":
			return { ...next, editor: { seq: event.seq, op: event.op, text: event.text } };
		default:
			return next;
	}
}

/**
 * `state` once its host is gone, at the time `at`: nothing goes on, and what was under way stands as far as it came.
 * The queue stays as it is: its texts are the person's.
 */
export function withoutHost(state: ConversationState, at: number): ConversationState {
	const runs = new Map(state.runs);
	for (const run of state.runs.values()) {
		if (run.status === "running") runs.set(run.id, { ...run, status: "stopped", stoppedAt: at });
	}
	const session: SessionState = {
		...state.session,
		activity: { running: false, compacting: undefined, summarizingBranch: false, retry: undefined, bash: undefined },
		kernel: { running: false, tasks: [] },
		// The next host lists them as failed too.
		subagents: state.session.subagents.map((agent) =>
			agent.status === "running" ? { ...agent, status: "failed", endedAt: at } : agent,
		),
	};
	const next = { ...state, session, runs };
	const { streaming, streamingArgs } = state;
	if (streaming === undefined) return next;
	// No entry will come for the answer being written: it ends here as one the person stopped does.
	const content = streaming.content.map((part, index) => {
		const args = streamingArgs[index];
		if (part.type !== "toolCall" || args === undefined) return part;
		return { ...part, arguments: parsePartialJson(args) as ToolCall["arguments"] };
	});
	return appendEntry(
		{ ...next, streamingArgs: [] },
		{
			type: "message",
			id: `cut:${streaming.timestamp}`,
			parentId: state.leafId,
			timestamp: new Date(at).toISOString(),
			message: { ...streaming, content, stopReason: "aborted" },
		},
	);
}

function withSession(
	state: ConversationState,
	patch: Partial<SessionState>,
	cleared: readonly (keyof SessionState)[],
): ConversationState {
	// JSON cannot say that a field is `undefined` now, so the event names those.
	const gone = Object.fromEntries(cleared.map((field) => [field, undefined]));
	const session: SessionState = { ...state.session, ...patch, ...gone };
	// A `!` command that starts has written nothing yet.
	const command = session.activity.bash;
	if (command === undefined || state.session.activity.bash !== undefined) return { ...state, session };
	return { ...state, session, bash: [...state.bash, { command, output: "" }] };
}

function withActivity(state: ConversationState, patch: Partial<Activity>): ConversationState {
	return { ...state, session: { ...state.session, activity: { ...state.session.activity, ...patch } } };
}

function applyAgentEvent(state: ConversationState, event: WireAgentEvent): ConversationState {
	switch (event.type) {
		case "agent_start":
			return { ...withActivity(state, { running: true }), runFrom: state.leafId, cancelled: undefined };
		case "agent_settled":
			return { ...withActivity(state, { running: false }), streaming: undefined, streamingArgs: [] };
		case "message_start":
			return event.message.role === "assistant" ? { ...state, streaming: event.message, streamingArgs: [] } : state;
		case "message_update":
			return state.streaming === undefined ? state : applyDelta(state, state.streaming, event.assistantMessageEvent);
		case "message_end":
			// Its entry follows; until then the ended message stands where it was written.
			return event.message.role === "assistant" ? { ...state, streaming: event.message, streamingArgs: [] } : state;
		case "tool_execution_start":
			return withRun(state, {
				id: event.toolCallId,
				name: event.toolName,
				args: event.args,
				parent: event.parentToolCallId,
				status: "running",
				result: undefined,
				durationMs: undefined,
			});
		case "tool_execution_update":
			return withRun(state, {
				id: event.toolCallId,
				name: event.toolName,
				args: event.args,
				parent: event.parentToolCallId,
				status: "running",
				result: event.partialResult,
				durationMs: undefined,
			});
		case "tool_execution_end":
			return withRun(state, {
				id: event.toolCallId,
				name: event.toolName,
				args: state.runs.get(event.toolCallId)?.args,
				parent: event.parentToolCallId,
				status: event.isError ? "failed" : "done",
				result: event.result,
				durationMs: event.durationMs,
			});
		case "queue_update":
			return {
				...state,
				session: { ...state.session, queue: { steering: [...event.steering], followUp: [...event.followUp] } },
			};
		case "compaction_start":
			return { ...withActivity(state, { compacting: event.reason }), failure: undefined, cancelled: undefined };
		case "compaction_end":
			return {
				...withActivity(state, { compacting: undefined }),
				failure:
					event.aborted || event.errorMessage === undefined
						? undefined
						: { message: event.errorMessage, after: state.leafId },
				cancelled: event.aborted ? event.reason : undefined,
			};
		case "entry_appended":
			return appendEntry(state, event.entry);
		case "session_info_changed":
			return { ...state, session: { ...state.session, name: event.name } };
		case "thinking_level_changed":
			return { ...state, session: { ...state.session, thinkingLevel: event.level } };
		case "bash_execution_update": {
			const last = state.bash.at(-1);
			if (last === undefined) return state;
			return { ...state, bash: state.bash.with(-1, { ...last, output: last.output + event.delta }) };
		}
		default:
			return state;
	}
}

function withRun(state: ConversationState, run: ToolRun): ConversationState {
	return { ...state, runs: new Map(state.runs).set(run.id, run) };
}

/** `entry` appended at the leaf, or in the place of the entry with its id. */
function appendEntry(state: ConversationState, entry: SessionEntry): ConversationState {
	const at = state.entries.findIndex((each) => each.id === entry.id);
	if (at >= 0) return { ...state, entries: state.entries.with(at, entry) };
	const message = entry.type === "message" ? entry.message : undefined;
	const ran =
		message?.role === "bashExecution" ? state.bash.findIndex((each) => each.command === message.command) : -1;
	const written = message?.role === "assistant" && message.timestamp === state.streaming?.timestamp;
	return {
		...state,
		entries: [...state.entries, entry],
		leafId: entry.id,
		streaming: written ? undefined : state.streaming,
		bash: ran < 0 ? state.bash : state.bash.toSpliced(ran, 1),
	};
}

function applyDelta(state: ConversationState, message: AssistantMessage, delta: WireAssistantEvent): ConversationState {
	const content = [...message.content];
	const args = [...state.streamingArgs];
	switch (delta.type) {
		case "text_start":
			content[delta.contentIndex] = { type: "text", text: "" };
			break;
		case "text_delta": {
			const part = content[delta.contentIndex];
			if (part?.type === "text") content[delta.contentIndex] = { ...part, text: part.text + delta.delta };
			break;
		}
		case "text_end": {
			const part = content[delta.contentIndex];
			if (part?.type === "text") content[delta.contentIndex] = { ...part, text: delta.content };
			break;
		}
		case "thinking_start":
			content[delta.contentIndex] = { type: "thinking", thinking: "" };
			break;
		case "thinking_delta": {
			const part = content[delta.contentIndex];
			if (part?.type === "thinking")
				content[delta.contentIndex] = { ...part, thinking: part.thinking + delta.delta };
			break;
		}
		case "thinking_end": {
			const part = content[delta.contentIndex];
			if (part?.type === "thinking") content[delta.contentIndex] = { ...part, thinking: delta.content };
			break;
		}
		case "toolcall_start": {
			const call: ToolCall = { type: "toolCall", id: delta.id, name: delta.toolName, arguments: {} };
			content[delta.contentIndex] = call;
			args[delta.contentIndex] = "";
			break;
		}
		case "toolcall_delta":
			args[delta.contentIndex] = (args[delta.contentIndex] ?? "") + delta.delta;
			break;
		case "toolcall_end":
			content[delta.contentIndex] = delta.toolCall;
			args[delta.contentIndex] = undefined;
			break;
		default:
			// `start`, `done` and `error`: the message's start and end say the same.
			return state;
	}
	return { ...state, streaming: { ...message, content }, streamingArgs: args };
}
