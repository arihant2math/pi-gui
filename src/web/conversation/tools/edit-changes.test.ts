// An edit's changes before and after it ran.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Call } from "../model/rows.ts";
import { editChanges } from "./edit-changes.ts";

function edit(args: Record<string, unknown>, details?: unknown): Call {
	return {
		kind: "call",
		id: "e",
		name: "edit",
		args,
		status: "running",
		content: [],
		details,
		durationMs: undefined,
		nested: [],
		at: 0,
		endedAt: undefined,
	};
}

test("an edit that ran shows pi's diff", () => {
	const diff = " 1 one\n-2 two\n+2 TWO!\n 3 three";
	assert.deepEqual(editChanges(edit({ path: "a.txt", edits: [{ oldText: "two", newText: "TWO!" }] }, { diff })), {
		code: diff,
		form: "numbered",
	});
});

test("an edit not yet run shows each replacement's old lines removed and new lines added", () => {
	const edits = [
		{ oldText: "a\nb", newText: "c" },
		{ oldText: "d", newText: "" },
	];
	assert.deepEqual(editChanges(edit({ path: "a.txt", edits })), { code: "-a\n-b\n+c\n ...\n-d", form: "signed" });
});

test("replacements show as far as they are written", () => {
	assert.equal(editChanges(edit({ path: "a.txt" })), undefined);
	assert.equal(editChanges(edit({ edits: [{ oldText: "a" }] }))?.code, "-a");
	assert.equal(editChanges(edit({ edits: [{ oldText: "a", newText: "b" }, {}] }))?.code, "-a\n+b");
});

test("the older and the looser forms of the arguments read as pi reads them", () => {
	assert.equal(editChanges(edit({ oldText: "a", newText: "b" }))?.code, "-a\n+b");
	assert.equal(editChanges(edit({ edits: { oldText: "a", newText: "b" } }))?.code, "-a\n+b");
	assert.equal(editChanges(edit({ edits: '[{"oldText":"a","newText":"b"}]' }))?.code, "-a\n+b");
});
