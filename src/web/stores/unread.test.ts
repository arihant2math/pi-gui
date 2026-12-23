// When a session becomes unread and when it is read.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionSummary } from "../../protocol/methods.ts";
import type { SessionIndex } from "./session-index.ts";
import { nextUnread } from "./unread.ts";

function index(...sessions: [string, SessionSummary["status"]][]): SessionIndex {
	return {
		kind: "ready",
		sessions: sessions.map(([id, status]) => ({
			id,
			file: `/${id}`,
			cwd: "/code",
			name: undefined,
			firstMessage: undefined,
			createdAt: 0,
			modifiedAt: 0,
			messageCount: undefined,
			parentFile: undefined,
			settledAt: undefined,
			activeAt: undefined,
			status,
		})),
	};
}

test("a session that stops working elsewhere is unread; the one showing is not", () => {
	const before = index(["a", "working"], ["b", "working"], ["c", "idle"]);
	const after = index(["a", "idle"], ["b", "idle"], ["c", "idle"]);
	assert.deepEqual(nextUnread([], before, after, "b"), ["a"]);
});

test("showing a session reads it, and a deleted one leaves the marks", () => {
	const list = index(["a", "idle"], ["b", "idle"]);
	assert.deepEqual(nextUnread(["a", "b", "gone"], list, list, "a"), ["b"]);
});

test("nothing changed keeps the same list", () => {
	const list = index(["a", "idle"]);
	const now = ["a"];
	assert.equal(nextUnread(now, list, list, undefined), now);
});
