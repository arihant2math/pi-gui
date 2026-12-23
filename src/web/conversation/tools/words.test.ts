// The rules of a call's words and a run's summary, over cards written here.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Call, CallStatus, Step } from "../model/rows.ts";
import { defineToolCard } from "./card.ts";
import { messages } from "./messages.ts";
import { callFailure, callLabel, runSummary } from "./words.ts";

const PLACE = { session: "s", cwd: "/work" };

function call(name: string, status: CallStatus = "done", args: Record<string, unknown> = {}): Call {
	return {
		kind: "call",
		id: `${name}-${status}`,
		name,
		args,
		status,
		content: [],
		details: undefined,
		durationMs: undefined,
		nested: [],
		at: 0,
		endedAt: undefined,
	};
}

const THOUGHT: Step = { kind: "thought", id: "t", text: "Hm.", writing: false, at: 0 };

defineToolCard("bash", {
	describe: () => ({ kind: "command", verb: "Ran", object: "npm test", code: true }),
	running: () => ({ kind: "command", verb: "Running", object: "npm test", code: true }),
	failure: () => "exit 1",
	summary: messages.ranCommands,
});
defineToolCard("edit", {
	describe: () => ({ kind: "edit", verb: "Edited", object: "app.ts" }),
	summary: messages.editedFiles,
});
defineToolCard("grep", { describe: () => ({ kind: "search", verb: "Searched" }), summary: messages.searchedTimes });
defineToolCard("find", { describe: () => ({ kind: "search", verb: "Searched" }), summary: messages.searchedTimes });

test("a call's words are its card's running words until it is over", () => {
	assert.equal(callLabel(call("bash", "writing"), PLACE).verb, "Running");
	assert.equal(callLabel(call("bash", "running"), PLACE).verb, "Running");
	for (const status of ["done", "failed", "stopped"] as const) {
		assert.equal(callLabel(call("bash", status), PLACE).verb, "Ran");
	}
	assert.equal(callLabel(call("edit", "running"), PLACE).verb, "Edited");
});

test("a tool without a card is named, an MCP tool by its server", () => {
	assert.deepEqual(callLabel(call("web_fetch"), PLACE), { kind: "tool", verb: "Used", object: "web_fetch" });
	assert.equal(callLabel(call("mcp__radius__web_search", "running"), PLACE).object, "radius: web_search");
});

test("only a failed or stopped call has a failure word", () => {
	assert.equal(callFailure(call("bash", "failed")), "exit 1");
	assert.equal(callFailure(call("edit", "failed")), "failed");
	assert.equal(callFailure(call("web_fetch", "failed")), "failed");
	assert.equal(callFailure(call("bash", "stopped")), "stopped");
	assert.equal(callFailure(call("bash", "done")), undefined);
	assert.equal(callFailure(call("bash", "running")), undefined);
});

test("a run's summary has one part per tool, in the order first called", () => {
	const steps = [THOUGHT, call("bash"), call("edit"), call("bash"), call("edit"), call("bash"), call("bash")];
	assert.equal(runSummary(steps), "Ran 4 commands, edited 2 files");
	assert.equal(runSummary([call("edit"), call("bash")]), "Edited a file, ran a command");
});

test("tools sharing a summary count together", () => {
	assert.equal(
		runSummary([call("grep"), call("bash"), call("find"), call("grep")]),
		"Searched 3 times, ran a command",
	);
});

test("a tool without a summary is named with its count", () => {
	assert.equal(runSummary([call("web_fetch"), call("web_fetch"), call("web_fetch")]), "Used web_fetch 3 times");
	assert.equal(runSummary([call("bash"), call("web_fetch")]), "Ran a command, used web_fetch");
});

test("a run of only thinking says so", () => {
	assert.equal(runSummary([THOUGHT]), "Thought");
});
