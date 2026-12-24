// What a thought under a running line loses of its Markdown, and what it keeps.

import assert from "node:assert/strict";
import { test } from "node:test";
import { thoughtWords } from "./thought-words.ts";

/** A thought's words, that are the same once it is written and while it is. */
function words(thinking: string): string {
	const over = thoughtWords(thinking, false);
	assert.equal(thoughtWords(thinking, true), over);
	return over;
}

test("a name, a power and a glob keep their characters", () => {
	for (const text of [
		'the available mcp__pi_gui namespace, I\'ll check the api("mcp__pi_gui") listing',
		"call mcp__pi_gui__ask, read __init__.py, 2**8, src/**/*.ts",
		"__dirname and __filename, self.__init__() and __main__",
		'if __name__ == "__main__":',
		"x**2 + y**2, a ** b ** c",
		"src/**/*.ts and test/**/*.ts, or **/*.js and **/*.css",
	])
		assert.equal(words(text), text);
});

test("markers go", () => {
	assert.equal(words("**Checking the listing**"), "Checking the listing");
	assert.equal(words("a **bold** word, __bold text__, ~~gone~~, ***both***"), "a bold word, bold text, gone, *both*");
	assert.equal(words("**Read __init__.py and ~~2**8~~ `a**b`**"), "Read __init__.py and 2**8 a**b");
	assert.equal(words("这是**粗体**文字"), "这是粗体文字");
	assert.equal(words("# Plan\n\n- one\n* two\n> three"), "Plan\none\ntwo\nthree");
});

test("code is left as it is", () => {
	assert.equal(words("`**a**` and ``b`c``, `src/**` or `**/x`"), "**a** and b`c, src/** or **/x");
	assert.equal(words("Run:\n```py\n# __all__\n**x**\n```\n**then** this"), "Run:\n# __all__\n**x**\nthen this");
});

test("a marker without a partner goes only while its line is written", () => {
	assert.equal(thoughtWords("**Checking the", true), "Checking the");
	assert.equal(thoughtWords("Look at `src/**/*.ts", true), "Look at src/**/*.ts");
	assert.equal(thoughtWords("f(**kwargs)\nand **so", true), "f(**kwargs)\nand so");
	assert.equal(thoughtWords("f(*args, **kwargs)", false), "f(*args, **kwargs)");
});
