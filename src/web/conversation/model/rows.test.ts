// The transcript's rules: what is a row, what belongs to a run, what the live tail shows.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ModelRef, SessionEntry, SessionSnapshot, SessionState } from "../../../protocol/session.ts";
import { applyEvent } from "./events.ts";
import { KeptValues } from "./kept.ts";
import { type Call, conversationRows, type Detail, type Row } from "./rows.ts";
import { type ConversationState, createConversation } from "./state.ts";
import { conversationSummary } from "./summary.ts";
import { agentEvents, assistant, call, chain, restingState, snapshotOf, toolResult, update, user } from "./testing.ts";

function rowsOf(state: ConversationState, detail: Detail = 2): readonly Row[] {
	return conversationRows(state, detail, new KeptValues());
}

/** The rows in short: each row's kind, a run with its steps' ids, a marker with what it marks. */
function shape(rows: readonly Row[]): string[] {
	return rows.map((row) => {
		if (row.kind === "run") return `run(${row.steps.map((step) => step.id).join(" ")})${row.going ? "*" : ""}`;
		if (row.kind === "marker") return `marker(${row.marker.type})`;
		if (row.kind === "answer") return `answer(${row.text})`;
		if (row.kind === "user") return `user(${row.text})`;
		return row.kind;
	});
}

function running(snapshot: SessionSnapshot): SessionSnapshot {
	const state = restingState();
	return { ...snapshot, state: { ...state, activity: { ...state.activity, running: true } } };
}

const thinking = (text: string) => ({ type: "thinking" as const, thinking: text });
const text = (words: string) => ({ type: "text" as const, text: words });

/** A turn: thinking and two calls, a note with a third call, the answer. */
const TURN = chain(
	user(1, "fix it"),
	assistant(2, [thinking("hm"), call("c1", "read"), call("c2", "read")]),
	toolResult(3, "c1", "one"),
	toolResult(4, "c2", "two"),
	assistant(5, [text("Found it."), call("c3", "edit")]),
	toolResult(6, "c3", "ok"),
	assistant(7, [text("Done.")]),
);

test("the work between two texts is one run; a text ends it", () => {
	const rows = rowsOf(createConversation(snapshotOf(TURN)));
	assert.deepEqual(shape(rows), [
		"edge",
		"user(fix it)",
		"run(t:2 c1 c2)",
		"answer(Found it.)",
		"run(c3)",
		"answer(Done.)",
	]);
	const [, , first, note, , answer] = rows;
	assert.deepEqual(first?.kind === "run" && [first.id, first.from, first.to, first.going], ["t:2", 2, 4, false]);
	assert.equal(note?.kind === "answer" && note.final, false);
	assert.equal(answer?.kind === "answer" && answer.final, true);
});

test("a run that ends with a thought ends with the thought's answer, once that is written", () => {
	const endedAt = (at: number, entry: SessionEntry) => ({ ...entry, timestamp: new Date(at).toISOString() });
	const [asked, thought] = chain(user(1, "why?"), assistant(2, [thinking("hm"), text("So.")]));
	const only = rowsOf(createConversation(snapshotOf([asked!, endedAt(9, thought!)])))[2];
	assert.deepEqual(only?.kind === "run" && [only.from, only.to], [2, 9]);

	const entries = chain(
		user(1, "go"),
		assistant(2, [call("c1", "read")]),
		toolResult(3, "c1", "one"),
		assistant(4, [thinking("hm"), text("Done.")]),
	);
	const after = rowsOf(createConversation(snapshotOf(entries.with(3, endedAt(8, entries[3]!)))))[2];
	assert.deepEqual(after?.kind === "run" && [after.from, after.to], [2, 8]);

	const streaming = assistant(2, [thinking("hm"), text("So")], { stopReason: "pending" });
	const written = rowsOf(createConversation(running(snapshotOf([asked!], { streaming }))))[2];
	assert.deepEqual(written?.kind === "run" && [written.going, written.from, written.to], [false, 2, undefined]);
});

test("the detail level moves thinking, notes and calls between the run and rows of their own", () => {
	const state = createConversation(snapshotOf(TURN));
	assert.deepEqual(shape(rowsOf(state, 1)), ["edge", "user(fix it)", "run(t:2 c1 c2 w:5 c3)", "answer(Done.)"]);
	assert.deepEqual(shape(rowsOf(state, 3)), [
		"edge",
		"user(fix it)",
		"thought",
		"run(c1 c2)",
		"answer(Found it.)",
		"run(c3)",
		"answer(Done.)",
	]);
	assert.deepEqual(shape(rowsOf(state, 4)), [
		"edge",
		"user(fix it)",
		"thought",
		"step",
		"step",
		"answer(Found it.)",
		"step",
		"answer(Done.)",
	]);
});

test("only the branch from the leaf shows", () => {
	const entries: SessionEntry[] = [
		...chain(user(1, "first"), assistant(2, [text("A")])),
		{ type: "message", id: "b1", parentId: "e1", timestamp: "", message: assistant(3, [text("B")]) },
	];
	assert.deepEqual(shape(rowsOf(createConversation(snapshotOf(entries)))), ["edge", "user(first)", "answer(B)"]);
	assert.deepEqual(shape(rowsOf(createConversation(snapshotOf(entries, { leafId: "e2" })))), [
		"edge",
		"user(first)",
		"answer(A)",
	]);
});

test("a call's status follows its result, then its execution, then the run", () => {
	const entries = chain(
		user(1, "go"),
		assistant(2, [call("ok", "bash"), call("bad", "bash"), call("live", "bash"), call("waiting", "bash")]),
		toolResult(3, "ok", "fine"),
		toolResult(4, "bad", "exit 1", { isError: true }),
	);
	const start = createConversation(running(snapshotOf(entries)));
	const state = agentEvents(1, {
		type: "tool_execution_update",
		toolCallId: "live",
		toolName: "bash",
		args: {},
		partialResult: { content: [{ type: "text", text: "so far" }], details: undefined },
	}).reduce(applyEvent, start);
	const run = rowsOf(state)[2];
	assert.ok(run?.kind === "run" && run.going);
	const calls = run.steps as Call[];
	assert.deepEqual(
		calls.map((each) => each.status),
		["done", "failed", "running", "running"],
	);
	assert.deepEqual(calls[2]?.content, [{ type: "text", text: "so far" }]);
	// The same calls once the run was stopped: what has no result was stopped with it.
	const stopped = rowsOf(createConversation(snapshotOf(entries)))[2];
	assert.deepEqual(stopped?.kind === "run" && stopped.steps.map((each) => (each as Call).status), [
		"done",
		"failed",
		"stopped",
		"stopped",
	]);
});

test("a call its run left without a result stays stopped in later runs", () => {
	const statuses = (state: ConversationState) =>
		rowsOf(state).flatMap((row) => (row.kind === "run" ? row.steps.map((step) => (step as Call).status) : []));
	const cut = [user(1, "go"), assistant(2, [call("c1", "bash")])];
	// The later run has started, its message is still to come.
	const started = agentEvents(1, { type: "agent_start" }).reduce(
		applyEvent,
		createConversation(snapshotOf(chain(...cut))),
	);
	assert.deepEqual(statuses(started), ["stopped"]);
	const asked = snapshotOf(chain(...cut, user(3, "go on")));
	assert.deepEqual(statuses(createConversation(running(asked))), ["stopped"]);

	// Its own run's calls may still be about to run, while their answer is written and after.
	const streaming = assistant(4, [call("c2", "bash")]);
	assert.deepEqual(statuses(createConversation(running({ ...asked, streaming }))), ["stopped", "running"]);
	const entries = chain(...cut, user(3, "go on"), streaming);
	assert.deepEqual(statuses(createConversation(running(snapshotOf(entries)))), ["stopped", "running"]);

	// An extension's message can start a run as well.
	const woken = chain(...cut, { type: "custom_message", customType: "note", content: "wake", display: false });
	assert.deepEqual(statuses(createConversation(running(snapshotOf(woken)))), ["stopped"]);
});

test("a script's calls are steps of its call, never rows", () => {
	const entries = chain(user(1, "go"), assistant(2, [call("s", "codemode", { code: "…" })]));
	const state = agentEvents(
		1,
		{ type: "tool_execution_start", toolCallId: "s", toolName: "codemode", args: { code: "…" } },
		{
			type: "tool_execution_start",
			toolCallId: "s/1",
			toolName: "bash",
			args: { command: "ls" },
			parentToolCallId: "s",
		},
		{ type: "tool_execution_start", toolCallId: "s/2", toolName: "read", args: { path: "a" }, parentToolCallId: "s" },
	).reduce(applyEvent, createConversation(running(snapshotOf(entries))));
	const rows = rowsOf(state);
	assert.deepEqual(shape(rows), ["edge", "user(go)", "run(s)*"]);
	const script = rows[2]?.kind === "run" ? (rows[2].steps[0] as Call) : undefined;
	assert.deepEqual(
		script?.nested.map((each) => [each.id, each.name, each.status]),
		[
			["s/1", "bash", "running"],
			["s/2", "read", "running"],
		],
	);

	// Once settled, the script's result records them.
	const settled = chain(
		user(1, "go"),
		assistant(2, [call("s", "codemode")]),
		toolResult(3, "s", "", {
			nestedCalls: { complete: true, calls: [{ id: "s/1", name: "bash", status: "error", error: "exit 2" }] },
		}),
	);
	const done = rowsOf(createConversation(snapshotOf(settled)))[2];
	const recorded = done?.kind === "run" ? (done.steps[0] as Call).nested[0] : undefined;
	assert.deepEqual([recorded?.status, recorded?.content], ["failed", [{ type: "text", text: "exit 2" }]]);
});

test("the message being written shows as it stands; a call's arguments as far as they are written", () => {
	const start = createConversation(running(snapshotOf(chain(user(1, "go")))));
	assert.deepEqual(shape(rowsOf(start)), ["edge", "user(go)", "run()*"]);
	const thinks = agentEvents(
		1,
		{ type: "message_start", message: assistant(2, [], { stopReason: "pending" }) },
		update({ type: "thinking_start", contentIndex: 0 }),
		update({ type: "thinking_delta", contentIndex: 0, delta: "hm" }),
	).reduce(applyEvent, start);
	const waiting = rowsOf(start)[2]!;
	const thinking = rowsOf(thinks)[2]!;
	// The line that waited is the line the steps come on.
	assert.equal(thinking.key, waiting.key);
	assert.deepEqual(thinking.kind === "run" && thinking.steps.map((step) => step.kind === "thought" && step.writing), [
		true,
	]);

	const writes = agentEvents(
		10,
		update({ type: "toolcall_start", contentIndex: 1, id: "c1", toolName: "write" }),
		update({ type: "toolcall_delta", contentIndex: 1, delta: '{"path":"a.ts","content":"let x' }),
	).reduce(applyEvent, thinks);
	const run = rowsOf(writes)[2];
	const written = run?.kind === "run" ? (run.steps[1] as Call) : undefined;
	assert.deepEqual([written?.status, written?.args], ["writing", { path: "a.ts", content: "let x" }]);

	const answers = agentEvents(
		20,
		{ type: "message_end", message: wrote },
		{ type: "entry_appended", entry: { type: "message", id: "e2", parentId: "e1", timestamp: "", message: wrote } },
		{ type: "message_start", message: assistant(3, [], { stopReason: "pending" }) },
		update({ type: "text_start", contentIndex: 0 }),
		update({ type: "text_delta", contentIndex: 0, delta: "All" }),
	).reduce(applyEvent, writes);
	const rows = rowsOf(answers);
	assert.deepEqual(shape(rows), ["edge", "user(go)", "run(t:2 c1)", "answer(All)"]);
	assert.equal(rows[3]?.kind === "answer" && rows[3].writing, true);
});
const wrote = assistant(2, [thinking("hm"), call("c1", "write")]);

test("markers: a compaction where it happened, a changed model, a stop; a retried failure says nothing", () => {
	const entries = chain(
		{ type: "model_change", provider: "a", modelId: "one" },
		{ type: "thinking_level_change", thinkingLevel: "high" },
		user(1, "go"),
		assistant(2, [text("A")]),
		{ type: "compaction", summary: "so far", firstKeptEntryId: "e3", tokensBefore: 1000 },
		{ type: "model_change", provider: "a", modelId: "two" },
		{ type: "model_change", provider: "a", modelId: "one" },
		{ type: "thinking_level_change", thinkingLevel: "low" },
		user(3, "again"),
		assistant(4, [], { stopReason: "error", errorMessage: "overloaded" }),
		// pi takes the failed answer out of the context before it tries again.
		{ type: "context_edit", targetId: "e10", replacement: null },
		assistant(5, [text("B")], { stopReason: "aborted" }),
		{ type: "branch_summary", fromId: "x", summary: "the other way" },
		{ type: "label", targetId: "e3", label: "start" },
		{ type: "something_new" } as never,
		user(6, "more"),
		assistant(7, [text("C")], { stopReason: "error", errorMessage: "no key" }),
	);
	const rows = rowsOf(createConversation(snapshotOf(entries)));
	assert.deepEqual(shape(rows), [
		"edge",
		"user(go)",
		"answer(A)",
		"marker(compacted)",
		// Back at the model it had: only the level changed.
		"marker(thinking)",
		"user(again)",
		"answer(B)",
		"marker(stopped)",
		"marker(branch)",
		"user(more)",
		"answer(C)",
		"failed",
	]);
	assert.deepEqual(rows.at(-1), { kind: "failed", key: "fail:7", reason: "error", message: "no key" });
});

test("a model or level changed while a call runs stands after its run, which goes on until the call is over", () => {
	const entries = chain(
		{ type: "model_change", provider: "a", modelId: "one" },
		{ type: "thinking_level_change", thinkingLevel: "high" },
		user(1, "go"),
		assistant(2, [call("c1", "bash"), call("c2", "bash")], by("one")),
		toolResult(3, "c1", "one"),
		{ type: "model_change", provider: "a", modelId: "two" },
		{ type: "thinking_level_change", thinkingLevel: "low" },
		toolResult(9, "c2", "two"),
		assistant(10, [call("c3", "bash")], by("two")),
	);
	const activity = { ...restingState().activity, running: true };
	const shapeUpTo = (count: number) =>
		shape(
			rowsOf(createConversation(snapshotOf(entries.slice(0, count), { state: { ...restingState(), activity } }))),
		);
	const markers = ["marker(model)", "marker(thinking)"];
	assert.deepEqual(shapeUpTo(7), ["edge", "user(go)", "run(c1 c2)*", ...markers]);
	assert.deepEqual(shapeUpTo(8), ["edge", "user(go)", "run(c1 c2)", ...markers, "run()*"]);
	assert.deepEqual(shapeUpTo(9), ["edge", "user(go)", "run(c1 c2)", ...markers, "run(c3)*"]);
});

/** Rows in short, a model's marker with the model. */
function models(entries: SessionEntry[], patch: Partial<SessionState> = {}, streaming?: AssistantMessage): string[] {
	const snapshot = snapshotOf(entries, { streaming });
	const rows = rowsOf(createConversation({ ...snapshot, state: { ...snapshot.state, ...patch } }));
	return shape(rows).map((said, index) => {
		const row = rows[index];
		return row?.kind === "marker" && row.marker.type === "model" ? `model(${row.marker.modelId})` : said;
	});
}

const named = (id: string): ModelRef => ({
	provider: "a",
	id,
	name: id,
	reasoning: true,
	images: true,
	contextWindow: 1,
});
const by = (model: string) => ({ provider: "a", model });
const change = (modelId: string) => ({ type: "model_change" as const, provider: "a", modelId });

test("a changed model: after a move in the tree the answers tell which it is, then the session", () => {
	const left = chain(
		change("one"),
		user(1, "go"),
		assistant(2, [text("A")], by("one")),
		change("two"),
		user(3, "on"),
		assistant(4, [text("B")], by("two")),
		change("one"),
		user(5, "more"),
		assistant(6, [text("C")], by("one")),
	);
	// Back to before "on", whose branch ends in the change to "two", with "one" chosen since.
	const back = (...items: Parameters<typeof chain>) => [
		...left,
		...chain(...items).map((entry, index) => ({
			...entry,
			id: `b${index + 1}`,
			parentId: index === 0 ? "e4" : `b${index}`,
		})),
	];
	const start = ["edge", "user(go)", "answer(A)"];
	const at = createConversation(snapshotOf(left, { leafId: "e4" }));
	const landed = rowsOf({ ...at, session: { ...at.session, model: named("one") } });
	assert.deepEqual(shape(landed), start);
	assert.deepEqual(models(back(user(7, "again")), { model: named("one") }), [...start, "user(again)"]);
	const answered = [user(7, "again"), assistant(8, [text("D")], by("one"))];
	assert.deepEqual(models(back(...answered), { model: named("one") }), [...start, "user(again)", "answer(D)"]);
	// A real switch to "two" shows, and so does "two" where no entry on the branch says it.
	const switched = [...start, "user(again)", "answer(D)", "model(two)"];
	assert.deepEqual(models(back(...answered, change("two")), { model: named("two") }), switched);
	assert.deepEqual(models(back(...answered), { model: named("two") }), switched);
	assert.deepEqual(models(back(...answered, user(9, "last"), assistant(10, [text("E")], by("two")))), [
		...switched,
		"user(last)",
		"answer(E)",
	]);
});

test("a model picked while an answer is written: its marker comes after that answer", () => {
	const entries = chain(change("one"), user(1, "go"), change("two"));
	const answer = assistant(2, [text("A")], by("one"));
	const patch = { model: named("two") };
	assert.deepEqual(models(entries, patch, answer), ["edge", "user(go)", "answer(A)"]);
	assert.deepEqual(models(chain(change("one"), user(1, "go"), change("two"), answer), patch), [
		"edge",
		"user(go)",
		"answer(A)",
		"model(two)",
	]);
	// Another one picked before "two" ever answered: "two" was never in force.
	const unused = chain(change("one"), user(1, "go"), change("two"), answer);
	assert.deepEqual(models(unused, { model: named("one") }), ["edge", "user(go)", "answer(A)"]);
	assert.deepEqual(
		models(chain(change("one"), user(1, "go"), change("two"), answer, change("three")), { model: named("three") }),
		["edge", "user(go)", "answer(A)", "model(three)"],
	);
});

test("the live tail: a compaction, a retry in place of its failure, queued messages", () => {
	const snapshot = snapshotOf(
		chain(user(1, "go"), assistant(2, [], { stopReason: "error", errorMessage: "overloaded" })),
	);
	const retry = { attempt: 1, maxAttempts: 3, until: 99, error: "overloaded" };
	const state = createConversation({
		...snapshot,
		state: {
			...snapshot.state,
			activity: { ...snapshot.state.activity, compacting: "threshold", retry },
			queue: { steering: ["a"], followUp: ["b"] },
		},
	});
	const rows = conversationRows(state, 2, new KeptValues());
	assert.deepEqual(shape(rows), ["edge", "user(go)", "compacting", "retry", "queued", "queued"]);
	assert.deepEqual(
		rows.slice(4).map((row) => row.kind === "queued" && [row.mode, row.text]),
		[
			["steer", "a"],
			["followUp", "b"],
		],
	);
});

test("a compaction: what it kept; one the person stopped says so where it said it was going on", () => {
	const entries = chain(user(1, "go"), assistant(2, [text("A")]), user(3, "on"), assistant(4, [text("B")]), {
		type: "compaction",
		summary: "so far",
		firstKeptEntryId: "e3",
		tokensBefore: 1000,
	});
	const done = rowsOf(createConversation(snapshotOf(entries))).at(-1);
	assert.deepEqual(done?.kind === "marker" && done.marker, {
		type: "compacted",
		summary: "so far",
		tokensBefore: 1000,
		kept: 2,
	});

	// The live marker and the one that says it was stopped are one row: the same key, another object.
	const kept = new KeptValues();
	const events = agentEvents(
		1,
		{ type: "compaction_start", reason: "manual" },
		{ type: "compaction_end", reason: "manual", result: undefined, aborted: true, willRetry: false },
	);
	const going = applyEvent(createConversation(snapshotOf(entries.slice(0, 4))), events[0]!);
	const live = conversationRows(going, 2, kept).at(-1);
	const stopped = conversationRows(applyEvent(going, events[1]!), 2, kept).at(-1);
	assert.equal(live?.kind, "compacting");
	assert.deepEqual(stopped, { kind: "marker", key: live?.key, marker: { type: "uncompacted", auto: false } });
});

test("a compaction that failed says so where it did, also once a waiting message went on, until the next one", () => {
	const entries = chain(user(1, "go"), assistant(2, [text("A")]), user(3, "on"), assistant(4, [text("B")]));
	const start = createConversation(snapshotOf(entries.slice(0, 2)));
	const events = agentEvents(
		1,
		{ type: "compaction_start", reason: "manual" },
		{
			type: "compaction_end",
			reason: "manual",
			result: undefined,
			aborted: false,
			willRetry: false,
			errorMessage: "refused",
		},
		{ type: "agent_start" },
		{ type: "entry_appended", entry: entries[2]! },
		{ type: "entry_appended", entry: entries[3]! },
		{ type: "agent_settled", aborted: false },
		{ type: "compaction_start", reason: "manual" },
	);
	const after = (count: number) => events.slice(0, count).reduce(applyEvent, start);
	const failed = ["edge", "user(go)", "answer(A)", "failed"];
	assert.deepEqual(shape(rowsOf(after(2))), failed);
	assert.equal(conversationSummary(after(2)).status, "failed");
	assert.deepEqual(shape(rowsOf(after(4))), [...failed, "user(on)", "run()*"]);
	assert.deepEqual(shape(rowsOf(after(6))), [...failed, "user(on)", "answer(B)"]);
	// The conversation went on: only the transcript still tells.
	assert.equal(conversationSummary(after(6)).status, "idle");
	assert.deepEqual(shape(rowsOf(after(7))), ["edge", "user(go)", "answer(A)", "user(on)", "answer(B)", "compacting"]);
});

test("messages of other kinds: a custom one only when displayed, the person's bash, a skill's call", () => {
	const entries = chain(
		user(
			1,
			'<skill name="pdf" location="/skills/pdf/SKILL.md">\nReferences are relative to /skills/pdf.\n\nRead it.\n</skill>\n\nmerge these',
		),
		{ type: "custom_message", customType: "note", content: "shown", display: true },
		{ type: "custom_message", customType: "note", content: "hidden", display: false },
		{
			role: "bashExecution",
			command: "ls",
			output: "a",
			exitCode: 1,
			cancelled: false,
			truncated: false,
			timestamp: 2,
			excludeFromContext: true,
		},
		{ role: "system", content: "prompt", timestamp: 3 },
	);
	const rows = rowsOf(createConversation(snapshotOf(entries)));
	assert.deepEqual(shape(rows), ["edge", "user(merge these)", "custom", "bash"]);
	assert.equal(rows[1]?.kind === "user" && rows[1].skill, "pdf");
	assert.deepEqual(rows[3]?.kind === "bash" && [rows[3].command, rows[3].exitCode, rows[3].excluded], ["ls", 1, true]);
});

test("the person's commands that are not entries yet stand one under the other, the last one running", () => {
	const snapshot = running(snapshotOf([], { bash: ["ls", "ls", "make"].map((command) => ({ command, output: "" })) }));
	snapshot.state.activity.bash = "make";
	const rows = rowsOf(createConversation(snapshot)).filter((row) => row.kind === "bash");
	assert.deepEqual(
		rows.map((row) => [row.key, row.command, row.running]),
		[
			["b:live:ls", "ls", false],
			["b:live:ls~2", "ls", false],
			["b:live:make", "make", true],
		],
	);
});

test("an unchanged row is the same object in the next pass", () => {
	const kept = new KeptValues();
	const start = createConversation(running(snapshotOf(TURN)));
	const before = conversationRows(start, 2, kept);
	const after = conversationRows(
		agentEvents(1, {
			type: "message_start",
			message: assistant(8, [text("More")], { stopReason: "pending" }),
		}).reduce(applyEvent, start),
		2,
		kept,
	);
	assert.equal(after.length, before.length + 1);
	for (const [index, row] of before.entries()) assert.equal(after[index], row);
});
