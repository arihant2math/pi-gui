// pi's codemode result texts, as real sessions hold them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { scriptResult } from "./script-result.ts";

test("a script's output stands without pi's header", () => {
	const texts = ["Script completed\nWall time 3.8 seconds\nOutput:\n", "one\n", "two"];
	assert.deepEqual(scriptResult(texts, false), { output: "one\ntwo", error: undefined });
	assert.equal(scriptResult(["Script completed\nWall time 0.1 seconds\nOutput:\n"], false).output, "");
});

test("a failed script's error stands apart from what it wrote before", () => {
	const texts = [
		"Script failed\nWall time 0.2 seconds\nOutput:\n",
		"before",
		"Script error:\nReferenceError: api is not defined\n    at cell1.ts:1:99",
	];
	assert.deepEqual(scriptResult(texts, true), {
		output: "before",
		error: "ReferenceError: api is not defined\n    at cell1.ts:1:99",
	});
});

test("a failure in other words is the error", () => {
	assert.deepEqual(scriptResult(["Invalid options line"], true), { output: "", error: "Invalid options line" });
});
