// The General section's rules: the control a setting takes in each scope, where its value comes from, what a typed text
// means, what a search finds, and the map of per-model levels written whole.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelInfo } from "../../../protocol/methods.ts";
import { type Layers, parseTyped, rowGroups, rowOf } from "./model.ts";
import { SETTINGS, settingAt } from "./settings.ts";
import { foldedRows, levelInForce, levelRows, withLevel } from "./thinking-levels.ts";

function setting(key: string) {
	const found = settingAt(key);
	assert.ok(found, key);
	return found;
}

const NOTHING: Layers = { global: {}, project: {} };

test("Global shows the person's value, else pi's default, with the control of the setting's kind", () => {
	const layers: Layers = { global: { compaction: { enabled: false }, treeFilterMode: "all" }, project: {} };
	assert.deepEqual(rowOf(setting("compaction.enabled"), layers, "global").control, { kind: "switch", checked: false });
	assert.deepEqual(rowOf(setting("compaction.enabled"), NOTHING, "global").control, { kind: "switch", checked: true });
	// Two values are both in sight; more open a menu.
	assert.equal(rowOf(setting("steeringMode"), NOTHING, "global").control.kind, "choice");
	const filter = rowOf(setting("treeFilterMode"), layers, "global");
	assert.equal(filter.control.kind, "pick");
	assert.equal(filter.origin, "global");
	assert.equal(rowOf(setting("steeringMode"), NOTHING, "global").origin, "default");
	// A number not set is an empty field over pi's default.
	assert.deepEqual(rowOf(setting("compaction.reserveTokens"), NOTHING, "global").control, {
		kind: "number",
		text: "",
		placeholder: "16,384",
		unit: undefined,
	});
});

test("a project's row can take its value away, and says where the value comes from", () => {
	const layers: Layers = {
		global: { compaction: { enabled: false, keepRecentTokens: 9000 } },
		project: { compaction: { enabled: true } },
	};
	const own = rowOf(setting("compaction.enabled"), layers, "project");
	assert.equal(own.origin, "project");
	assert.ok(own.control.kind === "pick");
	assert.deepEqual(
		own.control.options.map(({ label, value }) => [label, value]),
		[
			["Off (Global)", null],
			["On", true],
			["Off", false],
		],
	);
	assert.equal(own.control.chosen, "true");
	// Global's row says the project holds its own.
	assert.equal(rowOf(setting("compaction.enabled"), layers, "global").overridden, true);
	// Without a value of the project's, Global's holds and shows as what the field falls back to.
	const inherited = rowOf(setting("compaction.keepRecentTokens"), layers, "project");
	assert.equal(inherited.origin, "global");
	assert.deepEqual(inherited.control, { kind: "number", text: "", placeholder: "9,000", unit: undefined });
	// pi reads some settings from the person's file only: a project has no row for them.
	const listed = (scope: "global" | "project") =>
		rowGroups(SETTINGS, layers, scope, "").flatMap((group) => group.rows.map((row) => row.setting.key));
	assert.ok(listed("global").includes("defaultProjectTrust"));
	assert.ok(!listed("project").includes("defaultProjectTrust"));
});

test("a value the file holds in another form or outside pi's list still shows", () => {
	const timeout = setting("httpIdleTimeoutMs");
	const disabled = rowOf(timeout, { global: { httpIdleTimeoutMs: "disabled" }, project: {} }, "global").control;
	assert.ok(disabled.kind === "pick");
	assert.equal(disabled.options.find((option) => option.id === disabled.chosen)?.label, "Off");
	const odd = rowOf(timeout, { global: { httpIdleTimeoutMs: 45_000 }, project: {} }, "global").control;
	assert.ok(odd.kind === "pick");
	assert.equal(odd.options.at(-1)?.value, 45_000);
	// A value of the wrong kind reads as not set.
	assert.deepEqual(
		rowOf(setting("compaction.enabled"), { global: { compaction: { enabled: "yes" } }, project: {} }, "global")
			.control,
		{
			kind: "switch",
			checked: true,
		},
	);
});

test("a typed number is a whole number in range; an empty field takes the value away", () => {
	const tokens = setting("compaction.reserveTokens");
	assert.deepEqual(parseTyped(tokens, " 12,000 "), { value: 12000 });
	assert.deepEqual(parseTyped(tokens, ""), { value: null });
	assert.ok("refused" in parseTyped(tokens, "-1"));
	assert.ok("refused" in parseTyped(tokens, "1.5"));
	assert.ok("refused" in parseTyped(tokens, "many"));
	assert.deepEqual(parseTyped(setting("shellPath"), " /bin/zsh "), { value: "/bin/zsh" });
});

test("a duration is typed in seconds and kept in milliseconds", () => {
	const delay = setting("retry.baseDelayMs");
	assert.deepEqual(rowOf(delay, { global: { retry: { baseDelayMs: 500 } }, project: {} }, "global").control, {
		kind: "number",
		text: "0.5",
		placeholder: "2",
		unit: "s",
	});
	assert.deepEqual(parseTyped(delay, "1.5"), { value: 1500 });
	assert.ok("refused" in parseTyped(delay, "-1"));
});

test("a search finds rows by label, description, key and values, and drops empty groups", () => {
	const keys = (query: string) =>
		rowGroups(SETTINGS, NOTHING, "global", query).flatMap((group) => group.rows.map((row) => row.setting.key));
	assert.deepEqual(keys("steering"), ["steeringMode"]);
	assert.deepEqual(keys("WEBSOCKET"), ["transport"]);
	assert.deepEqual(keys("retry delay"), [
		"retry.baseDelayMs",
		"retry.maxAgentDelayMs",
		"retry.provider.maxRetryDelayMs",
	]);
	assert.deepEqual(rowGroups(SETTINGS, NOTHING, "global", "no such thing"), []);
	assert.deepEqual(
		rowGroups(SETTINGS, NOTHING, "global", "images").map((group) => group.heading),
		["Images"],
	);
});

test("the level in force for a model is the project's, else Global's, else the default level", () => {
	const global = { defaultThinkingLevel: "low", modelThinkingLevels: { "a/m.1": "high" } };
	const project = { defaultThinkingLevel: "off", modelThinkingLevels: { "a/m.1": "minimal" } };
	assert.equal(levelInForce({ global, project }, "a/m.1"), "minimal");
	assert.equal(levelInForce({ global, project: { ...project, modelThinkingLevels: null } }, "a/m.1"), "high");
	assert.equal(levelInForce({ global, project }, "b/m.2"), "off");
	assert.equal(levelInForce({ global, project: {} }, "b/m.2"), "low");
	assert.equal(levelInForce(NOTHING, "b/m.2"), "medium");
});

test("per-model levels are one map, changed whole", () => {
	assert.deepEqual(withLevel({ "a/m.1": "high" }, "b/m.2", "low"), { "a/m.1": "high", "b/m.2": "low" });
	assert.deepEqual(withLevel({ "a/m.1": "high", "b/m.2": "low" }, "a/m.1", null), { "b/m.2": "low" });
	assert.equal(withLevel({ "a/m.1": "high" }, "a/m.1", null), null);

	const model = (id: string, available: boolean): ModelInfo => ({
		provider: "a",
		id,
		name: id,
		reasoning: true,
		images: false,
		contextWindow: 1000,
		available,
		thinkingLevels: ["off", "low", "high"],
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	});
	const layers: Layers = { global: { modelThinkingLevels: { "a/m.1": "high", "a/gone": "low" } }, project: {} };
	const rows = levelRows([model("m.1", true), model("m.2", true), model("off", false)], layers, "global");
	// The models offered now, then the saved one nobody offers any more.
	assert.deepEqual(
		rows.map((row) => [row.key, row.chosen, row.gone]),
		[
			["a/m.1", "high", false],
			["a/m.2", "", false],
			["a/gone", "low", true],
		],
	);
	// Many models: the fold keeps to those with a level, the search finds the rest.
	const many = Array.from({ length: 30 }, (_, at) => model(`m.${at}`, true));
	assert.deepEqual(
		foldedRows(levelRows(many, layers, "global")).rows.map((row) => row.key),
		["a/m.1", "a/gone"],
	);
	assert.equal(foldedRows(rows).cut, false);
	// In a project the first choice gives the level back to Global.
	assert.equal(levelRows([model("m.1", true)], layers, "project")[0]?.options[0]?.label, "high (Global)");
});
