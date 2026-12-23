import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEntry } from "../../protocol/session.ts";
import { lastAnswerText } from "./last-answer.ts";

function answer(stopReason: string, ...content: object[]): SessionEntry {
	return { type: "message", id: "", parentId: null, message: { role: "assistant", stopReason, content } } as never;
}
const text = (words: string) => ({ type: "text", text: words });
const call = { type: "toolCall", id: "c", name: "bash", arguments: {} };

test("the last answer is the last one that said something or ended on its own", () => {
	const branch = [
		answer("stop", text("First.")),
		answer("toolUse", text("Let me look. "), call),
		answer("toolUse", call),
		answer("aborted"),
	];
	// The turns that only called a tool or were stopped are passed over, as pi's `/copy` passes them.
	assert.equal(lastAnswerText(branch), "Let me look.");
	// An answer that ended normally stays the last one even when it said nothing.
	assert.equal(lastAnswerText([...branch, answer("stop")]), undefined);
	assert.equal(lastAnswerText([]), undefined);
});
