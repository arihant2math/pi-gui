// What Find in conversation reads of a transcript's rows.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Call, Row } from "./rows.ts";
import { matchingRows } from "./search.ts";

function call(args: Record<string, unknown>, output: string, nested: Call[] = []): Call {
	return {
		kind: "call",
		id: "c",
		name: "bash",
		args,
		status: "done",
		content: [{ type: "text", text: output }],
		details: undefined,
		durationMs: undefined,
		nested,
		at: 0,
		endedAt: undefined,
	};
}

const rows: Row[] = [
	{ kind: "edge", key: "edge" },
	{ kind: "user", key: "u:1", entryId: "1", text: "Where is the Swallow?", images: [], skill: undefined, at: 1 },
	{
		kind: "run",
		key: "run:u:1",
		id: "c",
		steps: [
			{ kind: "thought", id: "t", text: "A swallow, hidden behind the line.", writing: false, at: 2, endedAt: 2 },
			call({ command: "ls nests" }, "sparrow\n", [call({ edits: [{ newText: "a SWALLOW's nest" }] }, "")]),
		],
		going: false,
		from: 2,
		to: 3,
		waitingWords: undefined,
		thoughtWords: undefined,
	},
	{ kind: "answer", key: "a:4", text: "In the barn.", at: 4, writing: false, final: true, calls: [] },
	{
		kind: "thought",
		key: "th:5",
		thought: { kind: "thought", id: "t5", text: "Swallows.", writing: false, at: 5, endedAt: 5 },
		open: false,
	},
	{
		kind: "bash",
		key: "b:6",
		command: "echo swallow",
		output: "",
		running: false,
		exitCode: 0,
		cancelled: false,
		fullOutputPath: undefined,
		excluded: false,
	},
];

test("a row matches by its text, whatever the letter case", () => {
	assert.deepEqual(matchingRows(rows, "SWALLOW"), ["u:1", "run:u:1", "th:5", "b:6"]);
	assert.deepEqual(matchingRows(rows, "barn"), ["a:4"]);
});

test("a run matches by its calls' arguments and output, nested ones too, not by a thought behind its line", () => {
	assert.deepEqual(matchingRows(rows, "sparrow"), ["run:u:1"]);
	assert.deepEqual(matchingRows(rows, "nests"), ["run:u:1"]);
	assert.deepEqual(matchingRows(rows, "hidden behind"), []);
});

test("a call's output matches as it is shown, without its colours", () => {
	const row: Row = { kind: "step", key: "s", call: call({}, "\x1b[31mred\x1b[0m \x1b[1mbold\x1b[0m") };
	assert.deepEqual(matchingRows([row], "red bold"), ["s"]);
	assert.deepEqual(matchingRows([row], "[31m"), []);
});

test("an empty query matches nothing", () => {
	assert.deepEqual(matchingRows(rows, ""), []);
	assert.deepEqual(matchingRows(rows, "  "), []);
});
