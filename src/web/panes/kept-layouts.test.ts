// The kept layouts' rules: the sessions used last stay, what can't be read is dropped; and where a view opens.

import assert from "node:assert/strict";
import { test } from "node:test";
import { KEPT, type KeptLayout, keepLayout, layoutOf, parseKeptLayouts } from "./kept-layouts.ts";
import { CONVERSATION, FRESH_LAYOUT, paneId, withPaneOpen } from "./session-layout.ts";

const STEPS = paneId("steps", undefined);
const INFO = paneId("info", undefined);
const withSteps = withPaneOpen(FRESH_LAYOUT, STEPS, undefined);

test("the 50 sessions used last are kept, the one used last first", () => {
	let kept: readonly KeptLayout[] = [];
	for (let at = 0; at < KEPT + 5; at++) kept = keepLayout(kept, `s${at}`, withSteps);
	kept = keepLayout(kept, "s10", FRESH_LAYOUT);
	assert.equal(kept.length, KEPT);
	assert.deepEqual(
		kept.slice(0, 3).map((each) => each.session),
		["s10", "s54", "s53"],
	);
	assert.equal(layoutOf(kept, "s54"), withSteps);
	assert.equal(layoutOf(kept, "s0"), FRESH_LAYOUT, "a session used too long ago shows the fresh layout");
});

test("what was stored is read back, an unreadable entry alone dropped", () => {
	const stored: unknown = JSON.parse(
		JSON.stringify([
			{ session: "kept", tree: withSteps },
			{ session: "no tree" },
			{ session: "not a tree", tree: { kind: "group", tabs: "steps" } },
			{ session: "no conversation", tree: { kind: "group", paneGroup: "g1", tabs: [STEPS], active: STEPS } },
			"text",
			{ session: 7, tree: withSteps },
		]),
	);
	assert.deepEqual(parseKeptLayouts(stored), [{ session: "kept", tree: withSteps }]);
	assert.equal(parseKeptLayouts({ kept: withSteps }), undefined);
});

test("a view opens beside the conversation, then joins the group that took the last one", () => {
	assert.ok(withSteps.kind === "split" && withSteps.direction === "row");
	assert.deepEqual(withSteps.sizes, [0.6, 0.4]);
	const [chat, side] = withSteps.children;
	assert.ok(chat.kind === "group" && side.kind === "group");
	assert.deepEqual([chat.tabs, side.tabs], [[CONVERSATION], [STEPS]]);

	const joined = withPaneOpen(withSteps, INFO, undefined);
	assert.ok(joined.kind === "split");
	assert.deepEqual(joined.children[1], { ...side, tabs: [STEPS, INFO], active: INFO });

	// The conversation's group is never the one a view joins, also when a "+" there asked.
	const fromChat = withPaneOpen(withSteps, INFO, chat.paneGroup);
	assert.deepEqual(fromChat, joined);

	// A view open already is only shown.
	const shown = withPaneOpen(joined, STEPS, undefined);
	assert.ok(shown.kind === "split");
	assert.deepEqual(shown.children[1], { ...side, tabs: [STEPS, INFO], active: STEPS });
});
