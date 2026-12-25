import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEntry } from "../../../protocol/session.ts";
import { Used } from "./used.ts";

/** A usage of `output` tokens at a dollar each. */
function usage(output: number) {
	const cost = { input: 0, output, cacheRead: 0, cacheWrite: 0, total: output };
	return { input: 0, output, cacheRead: 0, cacheWrite: 0, totalTokens: output, cost };
}

const entry = (fields: object) => ({ id: "e", parentId: null, timestamp: "", ...fields }) as SessionEntry;
const answer = (model: string, output: number, responseModel?: string) =>
	entry({
		type: "message",
		message: { role: "assistant", provider: "p", model, responseModel, usage: usage(output) },
	});

test("a run's answers, summaries and subagents are counted by model", () => {
	const used = new Used({ provider: "p", model: "first" });
	const compaction = entry({ type: "compaction", summary: "So far.", usage: usage(1) });
	for (const each of [
		compaction,
		answer("router", 10, "small"),
		compaction,
		entry({ type: "message", message: { role: "toolResult", content: [] } }),
		entry({ type: "message", message: { role: "toolResult", content: [], usage: usage(100) } }),
		entry({ type: "usage", kind: "subagent", provider: "q", model: "small", usage: usage(1000) }),
		entry({ type: "usage", kind: "subagent", provider: "p", model: "small", usage: usage(10_000) }),
		answer("large", 100_000),
	]) {
		used.count(each);
	}

	assert.deepEqual(used.byModel(), [
		{ provider: "p", model: "first", usage: usage(1) },
		{ provider: "p", model: "small", usage: usage(10_111) },
		{ provider: "q", model: "small", usage: usage(1000) },
		{ provider: "p", model: "large", usage: usage(100_000) },
	]);
	assert.equal(used.cost, 111_112);
});
