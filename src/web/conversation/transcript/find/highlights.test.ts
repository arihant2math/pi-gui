// Where Find in conversation marks what it looks for.

import assert from "node:assert/strict";
import { test } from "node:test";
import { placesIn } from "./highlights.ts";

function found(text: string, query: string): string[] {
	return placesIn(text, query).map(([start, end]) => text.slice(start, end));
}

test("every place is found, letter case ignored", () => {
	assert.deepEqual(placesIn("Cart, cart", "cART"), [
		[0, 4],
		[6, 10],
	]);
	assert.deepEqual(placesIn("Cart", " "), []);
});

test("a refused place doesn't hide one that starts inside it", () => {
	assert.deepEqual(
		placesIn("aaa", "aa", (start) => start > 0),
		[[1, 3]],
	);
});

test("a letter that is longer in lower case doesn't shift the places after it", () => {
	const text = "🚚 İİ to İstanbul cart";
	assert.deepEqual(found(text, "cart"), ["cart"]);
	assert.deepEqual(found(text, "bul"), ["bul"]);
	assert.deepEqual(found(text, "İstanbul"), ["İstanbul"]);
	assert.deepEqual(found(text, "🚚"), ["🚚"]);
	assert.deepEqual(found(text, "i"), ["İ", "İ", "İ"]);
});
