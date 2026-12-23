import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEntry } from "../../protocol/session.ts";
import { compactions } from "../conversation/model/usage.ts";
import { costByModel, showsBreakdown } from "./info-model.ts";

function usage(tokens: number, cost: number) {
	return { input: tokens, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: tokens, cost: { total: cost } };
}

function answer(provider: string, model: string, tokens: number, cost: number, responseModel?: string): SessionEntry {
	const message = { role: "assistant", provider, model, responseModel, content: [], usage: usage(tokens, cost) };
	return { type: "message", id: "", parentId: null, message } as never;
}

const ENTRIES: SessionEntry[] = [
	answer("anthropic", "claude-sonnet-5", 100, 0.5),
	answer("openai", "gpt-5.6", 300, 2),
	answer("anthropic", "claude-sonnet-5", 50, 0.25),
	// A router answers under the model it chose; a cache warm is billed to its model; a summary to none.
	answer("openrouter", "auto", 10, 0.01, "mistral-large"),
	{ type: "usage", kind: "cache_warm", provider: "openai", model: "gpt-5.6", usage: usage(40, 0.1) } as never,
	{ type: "compaction", summary: "", usage: usage(70, 0.05) } as never,
	{ type: "compaction", summary: "" } as never,
];

test("cost is summed by the model that answered, the dearest first", () => {
	assert.deepEqual(costByModel(ENTRIES), [
		{ model: "openai/gpt-5.6", cost: 2.1, tokens: 340 },
		{ model: "anthropic/claude-sonnet-5", cost: 0.75, tokens: 150 },
		{ model: undefined, cost: 0.05, tokens: 70 },
		{ model: "openrouter/mistral-large", cost: 0.01, tokens: 10 },
	]);
	assert.equal(compactions(ENTRIES), 2);
});

test("the breakdown shows only where it says more than the total", () => {
	const one = costByModel(ENTRIES.slice(0, 1));
	assert.equal(showsBreakdown(one, "anthropic/claude-sonnet-5"), false);
	assert.equal(showsBreakdown(one, "openai/gpt-5.6"), true);
	assert.equal(showsBreakdown(costByModel(ENTRIES), "openai/gpt-5.6"), true);
	assert.equal(showsBreakdown([], undefined), false);
});
