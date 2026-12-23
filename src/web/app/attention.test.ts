import assert from "node:assert/strict";
import { test } from "node:test";
import { attentionOf } from "./attention.ts";

test("a session asks for the person when it starts waiting, and when its run ends", () => {
	assert.equal(attentionOf("working", "waiting"), "waiting");
	assert.equal(attentionOf(undefined, "waiting"), "waiting");
	assert.equal(attentionOf("working", "idle"), "finished");
	assert.equal(attentionOf("working", "failed"), "failed");
	// Answered, it works on: nothing to say. Nor when a session that was at rest is opened or closed.
	assert.equal(attentionOf("waiting", "working"), undefined);
	assert.equal(attentionOf(undefined, "idle"), undefined);
	assert.equal(attentionOf("idle", undefined), undefined);
	assert.equal(attentionOf("waiting", "waiting"), undefined);
});
