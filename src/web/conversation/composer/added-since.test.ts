import assert from "node:assert/strict";
import { test } from "node:test";
import { addedSince } from "./added-since.ts";
import type { PasteChip } from "./chips.tsx";

const paste: PasteChip = { kind: "paste", id: "1", label: "Pasted", text: "long" };
const other: PasteChip = { ...paste, id: "2" };

test("what was added after the sent words is all that is left of a draft", () => {
	assert.deepEqual(addedSince(["one"], ["one"]), []);
	assert.deepEqual(addedSince(["one"], ["one and two"]), ["and two"]);
	assert.deepEqual(addedSince(["one"], ["one\n", other, " two"]), [other, " two"]);
	assert.deepEqual(addedSince(["see ", paste], ["see ", paste, " two"]), ["two"]);
	assert.deepEqual(addedSince([], ["two"]), ["two"]);
});

test("spaces around the sent words are neither sent nor added", () => {
	assert.deepEqual(addedSince(["one "], ["one"]), []);
	assert.deepEqual(addedSince(["one"], ["one  "]), []);
});

test("a draft whose sent words were changed is kept whole", () => {
	assert.deepEqual(addedSince(["one questoin"], ["one question"]), ["one question"]);
	assert.deepEqual(addedSince(["see ", paste], ["see ", other]), ["see ", other]);
	assert.deepEqual(addedSince(["see ", paste], ["see "]), ["see "]);
	assert.deepEqual(addedSince(["one ", paste], ["two"]), ["two"]);
	assert.deepEqual(addedSince(["one"], []), []);
});
