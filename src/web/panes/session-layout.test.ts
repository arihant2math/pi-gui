import assert from "node:assert/strict";
import { test } from "node:test";
import {
	CONVERSATION,
	FRESH_LAYOUT,
	paneId,
	panesInSight,
	withoutOthersOfKind,
	withPaneOpen,
} from "./session-layout.ts";
import { applyPaneEdit, groupOf, groupsOf, type PaneNode } from "./tree.ts";

const SIDE = paneId("side", undefined);
const FIRST = paneId("steps", "main a");
const SECOND = paneId("steps", "side b");

const open = (tree: PaneNode, pane: typeof SIDE) => withPaneOpen(tree, pane, undefined);

test("a view with one pane a session replaces it, also behind another tab", () => {
	const hidden = applyPaneEdit(open(open(FRESH_LAYOUT, SIDE), FIRST), { kind: "activate", pane: SIDE });
	const tree = withoutOthersOfKind(open(hidden, SECOND), SECOND);
	assert.deepEqual(
		groupsOf(tree).map(({ tabs, active }) => ({ tabs, active })),
		[
			{ tabs: [CONVERSATION], active: CONVERSATION },
			{ tabs: [SIDE, SECOND], active: SECOND },
		],
	);
});

test("the pane that takes another's place keeps its group", () => {
	const before = open(FRESH_LAYOUT, FIRST);
	const tree = withoutOthersOfKind(open(before, SECOND), SECOND);
	assert.equal(groupOf(tree, SECOND)?.paneGroup, groupOf(before, FIRST)?.paneGroup);
	assert.equal(groupOf(tree, FIRST), undefined);
});

test("the panes in sight are each group's tab in use, the zoomed group's alone, and one pane on a phone", () => {
	const tree = open(open(FRESH_LAYOUT, SIDE), FIRST);
	assert.deepEqual(panesInSight(tree, CONVERSATION, false), [CONVERSATION, FIRST]);
	assert.deepEqual(panesInSight(applyPaneEdit(tree, { kind: "zoom", pane: FIRST }), FIRST, false), [FIRST]);
	assert.deepEqual(panesInSight(tree, SIDE, true), [SIDE]);
});
