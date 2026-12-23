import assert from "node:assert/strict";
import { test } from "node:test";
import { assistant, chain, restingState, toolResult, user } from "../../model/testing.ts";
import { cacheHitRate, figuresOf, type Usage } from "./figures-model.ts";

function usage(input: number, cacheRead: number, cost: number): Usage {
	return {
		input,
		output: 10,
		cacheRead,
		cacheWrite: 0,
		totalTokens: input + cacheRead + 10,
		cost: { input: cost, output: cost, cacheRead: 0, cacheWrite: 0, total: 2 * cost },
	};
}

function stateOf(entries: ReturnType<typeof chain>, tokens: number | null, cost = 0) {
	const session = restingState();
	session.stats = { ...session.stats, cost, contextUsage: { tokens, contextWindow: 1000, percent: null } };
	return { entries, leafId: entries.at(-1)?.id ?? null, session };
}

test("the context warns above 70% and turns negative above 90%", () => {
	assert.equal(figuresOf(stateOf([], 700)).context?.semantic, "neutral");
	assert.equal(figuresOf(stateOf([], 701)).context?.semantic, "warning");
	assert.equal(figuresOf(stateOf([], 901)).context?.semantic, "negative");
	assert.equal(figuresOf(stateOf([], 5000)).context?.share, 1);
});

test("the context is not known right after a compaction, and there is none without a window", () => {
	assert.deepEqual(figuresOf(stateOf([], null)).context, {
		used: undefined,
		size: 1000,
		share: undefined,
		semantic: "neutral",
	});
	assert.equal(figuresOf({ entries: [], leafId: null, session: restingState() }).context, undefined);
});

test("the last request is the branch's newest answer that had a prompt", () => {
	const entries = chain(
		user(1, "hi"),
		assistant(2, [{ type: "text", text: "a" }], { usage: usage(100, 300, 0.01) }),
		user(3, "more"),
		assistant(4, [], { stopReason: "aborted" }),
	);
	const { last } = figuresOf(stateOf(entries, 0));
	assert.equal(last?.cacheRead, 300);
	assert.equal(cacheHitRate(last!), 0.75);
	assert.equal(figuresOf(stateOf([], 0)).last, undefined);
});

test("the cost sums by kind whatever used a model, a tool and a compaction too, and takes pi's total", () => {
	const entries = chain(
		assistant(1, [], { usage: usage(1, 0, 0.5) }),
		{ ...toolResult(2, "c1", "found"), usage: usage(1, 0, 0.125) },
		{ type: "compaction", summary: "so far", firstKeptEntryId: "e1", tokensBefore: 9, usage: usage(1, 0, 0.125) },
	);
	const figures = figuresOf(stateOf(entries, 0, 2));
	assert.deepEqual(figures.spent, { input: 0.75, output: 0.75, cacheRead: 0, cacheWrite: 0, total: 2 });
	assert.equal(figures.compactions, 1);
});
