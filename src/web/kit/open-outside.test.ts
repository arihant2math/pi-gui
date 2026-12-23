// Which addresses the page opens outside itself.

import assert from "node:assert/strict";
import { test } from "node:test";
import { openOutside, webAddress } from "./open-outside.ts";

test("only a web address opens, and its tab has no way back to the page", () => {
	const opened: unknown[][] = [];
	const browser = {
		window: { open: (...args: unknown[]) => opened.push(args) },
		navigator: { userActivation: { isActive: true } },
	};
	for (const [name, value] of Object.entries(browser)) Object.defineProperty(globalThis, name, { value });
	for (const url of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,x", "file:///etc/passwd", "x"]) {
		assert.equal(webAddress(url), undefined);
		assert.equal(openOutside(url), false);
	}
	assert.deepEqual(opened, []);
	assert.equal(openOutside("https://example.com/a b"), true);
	assert.deepEqual(opened, [["https://example.com/a%20b", "_blank", "noopener,noreferrer"]]);
});
