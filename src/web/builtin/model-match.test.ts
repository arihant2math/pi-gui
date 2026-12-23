import assert from "node:assert/strict";
import { test } from "node:test";
import { exactModel, nextLevel } from "./model-match.ts";

const MODELS = [
	{ provider: "anthropic", id: "claude-sonnet-5" },
	{ provider: "openrouter", id: "claude-sonnet-5" },
	{ provider: "openai", id: "gpt-5.6" },
];

test("a model is named by provider/id, or by an id only one model has", () => {
	assert.equal(exactModel("OpenRouter/Claude-Sonnet-5", MODELS), MODELS[1]);
	assert.equal(exactModel("gpt-5.6", MODELS), MODELS[2]);
	// Two providers offer it, and a part of a name is no name: pi opens its list for both.
	assert.equal(exactModel("claude-sonnet-5", MODELS), undefined);
	assert.equal(exactModel("gpt", MODELS), undefined);
});

test("the thinking level cycles through the model's levels and round again", () => {
	assert.equal(nextLevel("low", ["off", "low", "high"]), "high");
	assert.equal(nextLevel("high", ["off", "low", "high"]), "off");
	assert.equal(nextLevel("off", ["off"]), undefined);
});
