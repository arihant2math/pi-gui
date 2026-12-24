// What a tool's text loses before the page shows it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { plainText } from "./plain-text.ts";

test("a text loses its colours, links and control characters", () => {
	assert.equal(plainText("\x1b[31mred\x1b[0m \x1b[1mbold\x1b[m plain\n"), "red bold plain\n");
	assert.equal(plainText("\x1b[38;5;208ma\x1b[38:2::1:2:3mb\x1b[K\x1b[?25l"), "ab");
	assert.equal(plainText("\x1b]8;;https://example.com\x07one\x1b]8;;\x1b\\ two"), "one two");
	assert.equal(plainText("10%\r100%\r\n\x00\b"), "10%100%\n");
});

test("a text without them stays as it is", () => {
	assert.equal(plainText("a[0]\t[31m é 😀\n"), "a[0]\t[31m é 😀\n");
});
