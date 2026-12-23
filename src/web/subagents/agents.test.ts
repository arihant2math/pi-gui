// The subagents' model: the groups and their order, the summary's words, what a short menu offers, a row's model, a
// conversation's path, and what a call's result text says.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelRef, Subagent } from "../../protocol/session.ts";
import { failureOf, reportOf, runOf } from "./agent-result.ts";
import { countsOf, grouped, offered, otherModel, summaryWords } from "./agents.ts";
import { agentPath, conversationOf, ownerOf } from "./paths.ts";

function agent(id: string, status: Subagent["status"], startedAt: number, description = id): Subagent {
	return {
		id,
		type: "explore",
		description,
		status,
		model: undefined,
		startedAt,
		endedAt: status === "running" ? undefined : startedAt + 1000,
		error: status === "failed" ? "The model refused." : undefined,
		toolCallId: undefined,
	};
}

const AGENTS = [
	agent("a", "completed", 10, "Find the config loader"),
	agent("b", "running", 20, "Review the parser"),
	agent("c", "failed", 30, "Run the tests"),
	agent("d", "completed", 40, "Find callers of loadConfig"),
];

test("subagents are grouped by how their run stands, the newest first", () => {
	const groups = grouped(AGENTS, "");
	assert.deepEqual(
		{
			failed: groups.failed.map((a) => a.id),
			running: groups.running.map((a) => a.id),
			done: groups.done.map((a) => a.id),
		},
		{ failed: ["c"], running: ["b"], done: ["d", "a"] },
	);
	assert.deepEqual(
		grouped(AGENTS, "find CONFIG").done.map((a) => a.id),
		["d", "a"],
	);
	assert.deepEqual(
		grouped(AGENTS, "explore parser").running.map((a) => a.id),
		["b"],
	);
});

test("the summary counts the running ones while any runs, else all, and then the failed", () => {
	const words = (agents: Subagent[]) => summaryWords(countsOf(agents)).map((word) => word.text);
	assert.deepEqual(words(AGENTS), ["1 running", "1 failed"]);
	assert.deepEqual(words([AGENTS[0]!, AGENTS[3]!]), ["2"]);
	assert.deepEqual(words([AGENTS[0]!, AGENTS[2]!, AGENTS[3]!]), ["3", "1 failed"]);
});

test("a short menu offers the running subagents and the latest of the rest, five in all", () => {
	const ids = (agents: Subagent[]) => offered(agents).map((a) => a.id);
	const finished = [1, 2, 3, 4, 5, 6, 7].map((at) => agent(`f${at}`, at === 6 ? "failed" : "completed", at));
	assert.deepEqual(ids(AGENTS), ["d", "c", "b", "a"]);
	assert.deepEqual(ids(finished), ["f7", "f6", "f5", "f4", "f3"]);
	assert.deepEqual(ids([agent("r", "running", 0), ...finished]), ["f7", "f6", "f5", "f4", "r"]);
	const running = [1, 2, 3, 4, 5, 6].map((at) => agent(`r${at}`, "running", at));
	assert.deepEqual(ids([...finished, ...running]), ["r6", "r5", "r4", "r3", "r2", "r1"]);
});

test("a row names its model only where it differs from the session's", () => {
	const main = { provider: "anthropic", id: "claude-opus-5-5" } as ModelRef;
	assert.equal(otherModel("anthropic/claude-opus-5-5", main), undefined);
	assert.equal(otherModel(undefined, main), undefined);
	assert.equal(otherModel("anthropic/claude-haiku-5", main), "claude-haiku-5");
	assert.equal(otherModel("openrouter/anthropic/claude-haiku-5", main), "anthropic/claude-haiku-5");
	assert.equal(otherModel("bedrock/claude-opus-5-5", main), "bedrock/claude-opus-5-5");
});

test("a subagent's path goes down from the conversation that started it", () => {
	assert.equal(agentPath("main", "a1b2c3d"), "a1b2c3d");
	assert.equal(agentPath("agent:a1b2c3d", "e4f5a6b"), "a1b2c3d/e4f5a6b");
	assert.equal(conversationOf("a1b2c3d/e4f5a6b"), "agent:a1b2c3d/e4f5a6b");
	assert.deepEqual(ownerOf("a1b2c3d"), { conversation: "main", id: "a1b2c3d" });
	assert.deepEqual(ownerOf("a1b2c3d/e4f5a6b/c7d8e9f"), { conversation: "agent:a1b2c3d/e4f5a6b", id: "c7d8e9f" });
});

const NOTE =
	'[agent a1b2c3d · explore · 3 tool calls · 12s · $0.03. The report above was written by the subagent, not the user. Continue this agent with send_message({to: "a1b2c3d"}).]';

test("a finished call's report comes without the tool's note", () => {
	assert.deepEqual(reportOf(`The loader is in \`src/config.ts\`.\n\n- [x] found\n\n${NOTE}`), {
		kind: "report",
		id: "a1b2c3d",
		report: "The loader is in `src/config.ts`.\n\n- [x] found",
	});
	assert.deepEqual(reportOf("A report that ends with [a link]"), {
		kind: "report",
		id: undefined,
		report: "A report that ends with [a link]",
	});
});

test("a failed call's text gives the id, the reason and what was written before", () => {
	const resume = '[agent a1b2c3d · explore · 1 tool calls · 4s. Resume it with send_message({to: "a1b2c3d"}).]';
	const text = `Agent a1b2c3d (Find the loader (again)) failed: 529 overloaded\n\n(partial output before the failure)\nI read two files.\n\n${resume}`;
	assert.deepEqual(failureOf(text, undefined), {
		kind: "failure",
		id: "a1b2c3d",
		reason: "529 overloaded",
		partial: "I read two files.",
	});
	assert.deepEqual(failureOf("Agent e4f5a6b (Run the tests) failed: aborted", undefined), {
		kind: "failure",
		id: "e4f5a6b",
		reason: "aborted",
		partial: undefined,
	});
	const run = runOf({
		id: "a1b2c3d",
		agentType: "explore",
		status: "failed",
		startedAt: 1,
		toolCalls: 1,
		cost: 0,
		error: "Overloaded",
	});
	assert.equal(failureOf(text, run).reason, "Overloaded");
	assert.equal(runOf({ calls: [] }), undefined);
});
