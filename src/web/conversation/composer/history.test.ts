import assert from "node:assert/strict";
import { test } from "node:test";
import { HISTORY_LIMIT, recallHistory } from "./history.ts";

test("a text sent again is recalled once, where it was sent last", () => {
	assert.deepEqual(recallHistory(["a", "b", " "], ["/model", "a"]), ["b", "/model", "a"]);
});

test("the newest hundred are kept", () => {
	const sent = Array.from({ length: HISTORY_LIMIT + 5 }, (_, at) => `message ${at}`);
	const history = recallHistory(sent, []);
	assert.equal(history.length, HISTORY_LIMIT);
	assert.equal(history[0], "message 5");
});
