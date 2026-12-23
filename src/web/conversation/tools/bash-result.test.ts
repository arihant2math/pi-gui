// pi's bash result texts, as real sessions hold them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { bashResult } from "./bash-result.ts";

test("a command's output is its text", () => {
	assert.deepEqual(bashResult("a\nb\n", false, false), { output: "a\nb\n", status: undefined, exitCode: undefined });
	assert.equal(bashResult("(no output)", false, false).output, "");
});

test("a failed command's status is taken off its output", () => {
	assert.deepEqual(bashResult("MIT\npublic\n\n\nCommand exited with code 1", true, false), {
		output: "MIT\npublic\n",
		status: "Command exited with code 1",
		exitCode: 1,
	});
	assert.deepEqual(bashResult("Command aborted", true, false), {
		output: "",
		status: "Command aborted",
		exitCode: undefined,
	});
	assert.equal(
		bashResult("x\n\nCommand timed out after 30 seconds", true, false).status?.slice(8),
		"timed out after 30 seconds",
	);
});

test("a command that ran well keeps output that reads like a status", () => {
	assert.equal(bashResult("log:\n\nCommand aborted", false, false).output, "log:\n\nCommand aborted");
});

test("the note of the lines kept is no output", () => {
	const text = "b\nc\n\n[Showing lines 1856-2260 of 2260 (50.0KB limit). Full output: /tmp/pi-bash-1.log]";
	assert.equal(bashResult(text, false, true).output, "b\nc");
	assert.equal(bashResult(`${text}\n\nCommand exited with code 2`, true, true).output, "b\nc");
});
