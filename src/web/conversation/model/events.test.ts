// The reducer's rules: which events count, how a streaming message grows, where a new entry goes.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEvent, SessionSnapshot } from "../../../protocol/session.ts";
import { applyEvent, withoutHost } from "./events.ts";
import { type ConversationState, createConversation } from "./state.ts";
import { agentEvents, assistant, call, chain, restingState, snapshotOf, toolResult, update, user } from "./testing.ts";

function apply(state: ConversationState, events: SessionEvent[]): ConversationState {
	return events.reduce(applyEvent, state);
}

test("events the snapshot already has, and another conversation's, change nothing", () => {
	const state = createConversation(snapshotOf([], { seq: 5 }));
	assert.equal(
		applyEvent(state, { conversation: "main", seq: 5, type: "agent", event: { type: "agent_start" } }),
		state,
	);
	assert.equal(
		applyEvent(state, { conversation: "side", seq: 6, type: "agent", event: { type: "agent_start" } }),
		state,
	);
	const next = applyEvent(state, { conversation: "main", seq: 6, type: "agent", event: { type: "agent_start" } });
	assert.equal(next.session.activity.running, true);
	assert.equal(next.seq, 6);
});

test("deltas grow the streaming message; its entry takes its place", () => {
	const start = createConversation(snapshotOf(chain(user(1, "hi"))));
	const streaming = apply(
		start,
		agentEvents(
			1,
			{ type: "message_start", message: assistant(2, [], { stopReason: "pending" }) },
			update({ type: "thinking_start", contentIndex: 0 }),
			update({ type: "thinking_delta", contentIndex: 0, delta: "Let me " }),
			update({ type: "thinking_delta", contentIndex: 0, delta: "look." }),
			update({ type: "text_start", contentIndex: 1 }),
			update({ type: "text_delta", contentIndex: 1, delta: "Reading" }),
			update({ type: "toolcall_start", contentIndex: 2, id: "c1", toolName: "read" }),
			update({ type: "toolcall_delta", contentIndex: 2, delta: '{"path":"a.' }),
		),
	);
	assert.deepEqual(streaming.streaming?.content, [
		{ type: "thinking", thinking: "Let me look." },
		{ type: "text", text: "Reading" },
		{ type: "toolCall", id: "c1", name: "read", arguments: {} },
	]);
	assert.equal(streaming.streamingArgs[2], '{"path":"a.');

	const final = assistant(2, [
		{ type: "text", text: "Reading" },
		{ type: "toolCall", id: "c1", name: "read", arguments: { path: "a.ts" } },
	]);
	// The ended message stands until its entry comes, so its rows never leave.
	const ended = apply(streaming, agentEvents(20, { type: "message_end", message: final }));
	assert.equal(ended.streaming, final);
	assert.equal(ended.entries.length, 1);
	const entry = { type: "message" as const, id: "e2", parentId: "e1", timestamp: "", message: final };
	const appended = apply(ended, agentEvents(21, { type: "entry_appended", entry }));
	assert.equal(appended.streaming, undefined);
	assert.deepEqual([appended.entries.at(-1), appended.leafId], [entry, "e2"]);
});

test("a call being written in the snapshot goes on from its text", () => {
	const content = [{ type: "text" as const, text: "Writing" }, call("c1", "write", { path: "a.ts", content: "on" })];
	// As the socket delivers it.
	const snapshot: SessionSnapshot = JSON.parse(
		JSON.stringify(
			snapshotOf([], {
				streaming: assistant(2, content, { stopReason: "pending" }),
				streamingArgs: { 1: '{"path":"a.ts","content":"on' },
			}),
		),
	);
	const state = apply(
		createConversation(snapshot),
		agentEvents(1, update({ type: "toolcall_delta", contentIndex: 1, delta: "e, tw" })),
	);
	assert.deepEqual([...state.streamingArgs], [undefined, '{"path":"a.ts","content":"one, tw']);
});

test("tool executions are kept by call id, a script's calls with their parent", () => {
	const state = apply(
		createConversation(snapshotOf([])),
		agentEvents(
			1,
			{ type: "tool_execution_start", toolCallId: "c1", toolName: "codemode", args: { code: "x" } },
			{
				type: "tool_execution_start",
				toolCallId: "c1/1",
				toolName: "bash",
				args: { command: "ls" },
				parentToolCallId: "c1",
			},
			{
				type: "tool_execution_end",
				toolCallId: "c1/1",
				toolName: "bash",
				result: { content: [], details: undefined },
				isError: true,
				durationMs: 4,
				parentToolCallId: "c1",
			},
		),
	);
	assert.equal(state.runs.get("c1")?.status, "running");
	assert.deepEqual(
		{ ...state.runs.get("c1/1"), result: undefined },
		{
			id: "c1/1",
			name: "bash",
			args: { command: "ls" },
			parent: "c1",
			status: "failed",
			result: undefined,
			durationMs: 4,
		},
	);
});

test("a state event sets the fields it holds and empties the ones it names", () => {
	const start = createConversation(
		snapshotOf([], { state: { ...restingState(), name: "Old name", gitBranch: "main" } }),
	);
	// As the socket delivers it: JSON keeps no field that is `undefined`.
	const event: SessionEvent = JSON.parse(
		JSON.stringify({
			conversation: "main",
			seq: 1,
			type: "state",
			patch: { name: "New name", gitBranch: undefined },
			cleared: ["gitBranch"],
		}),
	);
	const { session } = applyEvent(start, event);
	assert.deepEqual([session.name, session.gitBranch], ["New name", undefined]);
	assert.ok("gitBranch" in session);
});

test("a snapshot brings the tool calls that are running", () => {
	const joined = createConversation(
		snapshotOf([], {
			toolCalls: [
				{
					toolCallId: "c1",
					toolName: "bash",
					args: { command: "make" },
					partialResult: { content: [{ type: "text", text: "cc main.c" }], details: undefined },
					parentToolCallId: undefined,
					startedAt: 1,
				},
			],
		}),
	);
	assert.deepEqual(joined.runs.get("c1"), {
		id: "c1",
		name: "bash",
		args: { command: "make" },
		parent: undefined,
		status: "running",
		result: { content: [{ type: "text", text: "cc main.c" }], details: undefined },
		durationMs: undefined,
	});
	const ended = apply(
		joined,
		agentEvents(1, {
			type: "tool_execution_end",
			toolCallId: "c1",
			toolName: "bash",
			result: { content: [], details: undefined },
			isError: false,
		}),
	);
	assert.deepEqual([ended.runs.get("c1")?.status, ended.runs.get("c1")?.args], ["done", { command: "make" }]);
});

test("a snapshot replaces the entries and what the person is asked", () => {
	const start = createConversation(snapshotOf(chain(user(1, "hi"))));
	const asked = applyEvent(start, {
		conversation: "main",
		seq: 1,
		type: "ui_request",
		request: { id: "r1", timeoutAt: undefined, kind: "confirm", title: "Sure?", message: "" },
	});
	assert.equal(asked.requests.length, 1);
	const entries = chain(user(1, "hi"), assistant(2, [{ type: "text", text: "Hello" }]), toolResult(3, "c", ""));
	const replaced = applyEvent(asked, {
		conversation: "main",
		seq: 2,
		type: "snapshot",
		snapshot: snapshotOf(entries, { seq: 2 }),
	});
	assert.equal(replaced.entries, entries);
	assert.equal(replaced.requests.length, 0);
	assert.equal(applyEvent(asked, { conversation: "main", seq: 3, type: "ui_dismiss", id: "r1" }).requests.length, 0);
});

test("a `!` command's output gathers until its message is an entry", () => {
	const start = createConversation(snapshotOf([]));
	const running = apply(start, [
		{
			conversation: "main",
			seq: 1,
			type: "state",
			patch: { activity: { ...start.session.activity, bash: "ls" } },
			cleared: [],
		},
		...agentEvents(
			2,
			{ type: "bash_execution_update", delta: "a\n" },
			{ type: "bash_execution_update", delta: "b\n" },
		),
	]);
	assert.deepEqual(running.bash, [{ command: "ls", output: "a\nb\n" }]);
	const done = apply(
		running,
		agentEvents(4, {
			type: "entry_appended",
			entry: {
				type: "message",
				id: "b1",
				parentId: null,
				timestamp: "",
				message: {
					role: "bashExecution",
					command: "ls",
					output: "a\nb\n",
					exitCode: 0,
					cancelled: false,
					truncated: false,
					timestamp: 1,
				},
			},
		}),
	);
	assert.deepEqual(done.bash, []);
});

test("`!` commands that have ended stay until their messages are entries, before a run too", () => {
	const start = createConversation(snapshotOf([]));
	// pi puts them aside from the moment it prepares a run: here it compacts first.
	const bash = (seq: number, command: string | undefined): SessionEvent => ({
		conversation: "main",
		seq,
		type: "state",
		patch: { activity: { ...start.session.activity, compacting: "threshold", bash: command } },
		cleared: [],
	});
	const wrote = (seq: number, delta: string) => agentEvents(seq, { type: "bash_execution_update", delta });
	const [one, two] = [
		{ command: "one", output: "1\n" },
		{ command: "two", output: "2\n" },
	];
	const both = apply(start, [
		bash(1, "one"),
		...wrote(2, "1\n"),
		bash(3, undefined),
		bash(4, "two"),
		...wrote(5, "2\n"),
	]);
	assert.deepEqual(both.bash, [one, two]);

	const [entry] = chain({
		role: "bashExecution",
		command: "one",
		output: "1\n",
		exitCode: 0,
		cancelled: false,
		truncated: false,
		timestamp: 1,
	});
	const over = apply(both, agentEvents(6, { type: "entry_appended", entry: entry! }));
	assert.deepEqual(over.bash, [two], "the one that still runs stays");
});

test("a `!` command in the snapshot stands with its output, and goes on", () => {
	const snapshot = snapshotOf([], { bash: [{ command: "make", output: "a\n" }] });
	snapshot.state.activity.bash = "make";
	const start = createConversation(snapshot);
	const running = apply(start, agentEvents(1, { type: "bash_execution_update", delta: "b\n" }));
	assert.deepEqual(running.bash, [{ command: "make", output: "a\nb\n" }]);
});

test("without its host the calls that ran are stopped with what they gave, those that ended stay", () => {
	const result = { content: [{ type: "text" as const, text: "a" }], details: undefined };
	const start = apply(
		createConversation(snapshotOf([])),
		agentEvents(
			1,
			{ type: "agent_start" },
			{ type: "tool_execution_start", toolCallId: "c1", toolName: "bash", args: {} },
			{ type: "tool_execution_end", toolCallId: "c1", toolName: "bash", result, isError: false, durationMs: 4 },
			{ type: "tool_execution_update", toolCallId: "c2", toolName: "bash", args: {}, partialResult: result },
		),
	);
	const gone = withoutHost(start, 9);
	assert.equal(gone.session.activity.running, false);
	assert.equal(gone.runs.get("c1"), start.runs.get("c1"));
	assert.deepEqual(gone.runs.get("c2"), { ...start.runs.get("c2"), status: "stopped", stoppedAt: 9 });
});

test("without its host the answer being written ends as far as it came", () => {
	const start = apply(
		createConversation(snapshotOf(chain(user(1, "hi")))),
		agentEvents(
			1,
			{ type: "message_start", message: assistant(2, [], { stopReason: "pending" }) },
			update({ type: "text_start", contentIndex: 0 }),
			update({ type: "text_delta", contentIndex: 0, delta: "Read" }),
			update({ type: "toolcall_start", contentIndex: 1, id: "c1", toolName: "read" }),
			update({ type: "toolcall_delta", contentIndex: 1, delta: '{"path":"a.' }),
		),
	);
	const gone = withoutHost(start, 9);
	assert.equal(gone.streaming, undefined);
	const last = gone.entries.at(-1);
	assert.equal(gone.leafId, last?.id);
	assert.ok(last?.type === "message" && last.message.role === "assistant");
	assert.equal(last.message.stopReason, "aborted");
	assert.deepEqual(last.message.content, [
		{ type: "text", text: "Read" },
		{ type: "toolCall", id: "c1", name: "read", arguments: { path: "a." } },
	]);
});
