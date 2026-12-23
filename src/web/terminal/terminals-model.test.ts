// The Terminals pane's model: which terminal shows as they open, end and close.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { PtyInfo } from "../../protocol/methods.ts";
import { closed, exited, LOADING, listed, opened } from "./terminals-model.ts";

const row = (number: number, code?: number): PtyInfo => ({ id: `t${number}`, number, cwd: "/work", exited: code });

test("a terminal is always shown while there is one", () => {
	let state = listed(LOADING, [row(1), row(2), row(3, 0)]);
	assert.equal(state.shown, "t2", "the newest that runs");
	state = opened(state, row(4));
	assert.equal(state.shown, "t4");
	state = exited(state, "t4", 1);
	assert.equal(state.shown, "t4", "an ended terminal stays shown");
	assert.equal(state.rows.at(-1)?.exited, 1);
	state = closed(state, "t4");
	assert.equal(state.shown, "t2");
	state = closed(closed(state, "t1"), "t2");
	assert.equal(state.shown, "t3", "an ended one when nothing runs");
	assert.equal(closed(state, "t3").shown, undefined);
	assert.equal(listed({ ...state, shown: "t3" }, [row(1), row(3, 0)]).shown, "t3", "listing anew keeps it");
});
