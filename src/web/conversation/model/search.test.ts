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

test("an answer matches by the words its Markdown shows, not by its marks", () => {
	const markdown = [
		"Alpha **beta** gamma *delta*. Use `total` here, see [the docs](https://example.com/hidden) for",
		"more. \\*Escaped\\* and ~~old~~ words.",
		"",
		"1. First **step**",
		"2. Second step",
		"",
		"| Name | Price |",
		"| --- | --- |",
		"| Cart `a` | 12 |",
		"",
		"```ts",
		"const **raw** = `kept`;",
		"```",
		"",
		"<details><summary>More</summary>Inside <b>the</b> fold</details>",
	].join("\n");
	const answer: Row = { kind: "answer", key: "a", text: markdown, at: 1, writing: false, final: true, calls: [] };
	const summary: Row = {
		kind: "marker",
		key: "m",
		marker: { type: "branch", summary: "Read **the** cart.\n\n<read-files>\nsrc/__init__.py\n</read-files>" },
	};
	const custom: Row = {
		kind: "custom",
		key: "c",
		customType: "x",
		text: "A **bold** word",
		images: [],
		details: null,
	};
	const finds = (query: string) => matchingRows([answer, summary, custom], query);
	const shown = ["beta gamma", "gamma delta.", "Use total here", "see the docs for more", "*Escaped* and old words"];
	shown.push("1. First step", "2. Second", "Cart a", "const **raw** = `kept`;", "Inside the fold");
	for (const query of shown) assert.deepEqual(finds(query), ["a"], query);
	assert.deepEqual(finds("read the cart"), ["m"]);
	assert.deepEqual(finds("src/__init__.py"), ["m"]);
	assert.deepEqual(finds("a bold word"), ["c"]);
	for (const query of ["**beta", "`total", "example.com/hidden", "here,see", "price cart"])
		assert.deepEqual(finds(query), [], query);
});

test("an empty query matches nothing", () => {
	assert.deepEqual(matchingRows(rows, ""), []);
	assert.deepEqual(matchingRows(rows, "  "), []);
});
