import assert from "node:assert/strict";
import { test } from "node:test";
import { pathArgument } from "./paths.ts";

test("a path argument is the first word or what stands in quotes, a leading ~ the home folder", () => {
	assert.equal(pathArgument("out.html and more", "/Users/ann"), "out.html");
	assert.equal(pathArgument('"~/My sessions/a b.jsonl" extra', "/Users/ann"), "/Users/ann/My sessions/a b.jsonl");
	assert.equal(pathArgument("~/x.jsonl", undefined), "~/x.jsonl");
	assert.equal(pathArgument("   ", "/Users/ann"), undefined);
	assert.equal(pathArgument('"unclosed', "/Users/ann"), undefined);
});
