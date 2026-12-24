// pi's bash result texts, as real sessions hold them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { bashResult } from "./bash-result.ts";

test("a command's output is its text", () => {
	assert.deepEqual(bashResult("a\nb\n", false, false), {
		output: "a\nb\n",
		status: undefined,
		exitCode: undefined,
		cut: false,
		fullOutputPath: undefined,
	});
	assert.equal(bashResult("(no output)", false, false).output, "");
});

test("a failed command's status is taken off its output", () => {
	assert.deepEqual(bashResult("MIT\npublic\n\n\nCommand exited with code 1", true, false), {
		output: "MIT\npublic\n",
		status: "Command exited with code 1",
		exitCode: 1,
		cut: false,
		fullOutputPath: undefined,
	});
	assert.deepEqual(bashResult("Command aborted", true, false), {
		output: "",
		status: "Command aborted",
		exitCode: undefined,
		cut: false,
		fullOutputPath: undefined,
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

test("the note before a status is taken for one without the result's details", () => {
	const note = "[Showing lines 1001-3000 of 3000. Full output: /tmp/pi-bash-1.log]";
	for (const status of [
		"Command timed out after 2 seconds",
		"Command aborted",
		"Command terminated without an exit code",
	]) {
		assert.deepEqual(bashResult(`b\nc\n\n${note}\n\n${status}`, true, false), {
			output: "b\nc",
			status,
			exitCode: undefined,
			cut: true,
			fullOutputPath: "/tmp/pi-bash-1.log",
		});
	}
	const lost =
		"c\n\n[Showing last 50.0KB of line 1 (line is 60.0KB). Could not save the full output: ENOSPC]\n\nCommand aborted";
	const { output, cut, fullOutputPath } = bashResult(lost, true, false);
	assert.deepEqual({ output, cut, fullOutputPath }, { output: "c", cut: true, fullOutputPath: undefined });
});

test("output that only reads like the note stays", () => {
	const text = "b\n\n[Showing 3 of 5 tests]";
	assert.equal(bashResult(`${text}\n\nCommand aborted`, true, false).output, text);
	const note = "b\n\n[Showing lines 1-2 of 3. Full output: /tmp/a.log]";
	assert.equal(bashResult(note, false, false).output, note);
});
