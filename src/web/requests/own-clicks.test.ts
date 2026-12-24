import assert from "node:assert/strict";
import { test } from "node:test";
import { OwnClicks } from "./own-clicks.ts";

/** Whether a click pressed at `timeStamp`, the `detail`th of its run, counts on a card. */
function click(clicks: OwnClicks, timeStamp: number, detail = 1): boolean {
	clicks.pressed({ detail, timeStamp });
	return clicks.has({ detail });
}

test("a click counts once the card has stood for a moment", () => {
	const clicks = new OwnClicks(1000);
	assert.equal(click(clicks, 990), false);
	assert.equal(click(clicks, 1120), false);
	assert.equal(click(clicks, 1700), true);
	assert.equal(click(clicks, 1800, 2), true);
});

test("the rest of a double-click that began before the card or too early on it doesn't count, however slow", () => {
	assert.equal(click(new OwnClicks(1000), 1900, 2), false);
	const clicks = new OwnClicks(1000);
	assert.equal(click(clicks, 1300), false);
	assert.equal(click(clicks, 1600, 2), false);
	assert.equal(click(clicks, 2200), true);
});

test("a press that began before the card doesn't count when it ends on it", () => {
	assert.equal(new OwnClicks(1000).has({ detail: 1 }), false);
});

test("a click made by a key always counts", () => {
	assert.equal(new OwnClicks(1000).has({ detail: 0 }), true);
});
