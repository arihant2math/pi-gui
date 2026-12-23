// pi's codemode result texts, as real sessions hold them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { scriptResult } from "./script-result.ts";

test("a script's output stands without pi's header", () => {
	const texts = ["Script completed\nWall time 3.8 seconds\nOutput:\n", "one\n", "two"];
	assert.deepEqual(scriptResult(texts, false), { output: "one\ntwo", error: undefined, task: undefined });
	assert.equal(scriptResult(["Script completed\nWall time 0.1 seconds\nOutput:\n"], false).output, "");
});

test("a failed script's error stands apart from what it wrote before", () => {
	const texts = [
		"Script failed\nWall time 0.2 seconds\nOutput:\n",
		"before",
		"Script error:\nReferenceError: api is not defined\n    at cell1.ts:1:99",
	];
	const result = {
		output: "before",
		error: "ReferenceError: api is not defined\n    at cell1.ts:1:99",
		task: undefined,
	};
	assert.deepEqual(scriptResult(texts, true), result);
	// The kernel's codemode joins a script's texts into one part.
	assert.deepEqual(scriptResult([texts[0], `${texts[1]}\n${texts[2]}`], true), result);
});

test("a failure in other words is the error", () => {
	assert.deepEqual(scriptResult(["Invalid options line"], true), {
		output: "",
		error: "Invalid options line",
		task: undefined,
	});
});

test("a script still running at its timeout names the task it goes on as", () => {
	const texts = [
		"Script moved to the background\nWall time 30.0 seconds\nOutput:\n",
		'<console_output>\nstart\n</console_output>\n[Still running; it continues as background task "cell7". A message arrives when it finishes, so don\'t sleep or poll for it; its exports become globals then. cancel("cell7") aborts its signal.]',
	];
	assert.deepEqual(scriptResult(texts, false), {
		output: "<console_output>\nstart\n</console_output>",
		error: undefined,
		task: "cell7",
	});
});
