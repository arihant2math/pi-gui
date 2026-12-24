// When a session becomes unread and when it is read.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionSummary } from "../../protocol/methods.ts";
import type { SessionIndex } from "./session-index.ts";
import { keepRead, nextUnread, unread } from "./unread.ts";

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

test("a session another window marks while this one shows it is read again, the others stay marked", () => {
	const kept = new Map<string, string>();
	const page = new EventTarget();
	const localStorage = {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => kept.set(key, value),
		removeItem: (key: string) => kept.delete(key),
	};
	for (const [name, value] of Object.entries({ localStorage, window: page }))
		Object.defineProperty(globalThis, name, { value });
	const otherWindowMarks = (...ids: string[]) => {
		kept.set("pi-gui.unread", JSON.stringify(ids));
		page.dispatchEvent(Object.assign(new Event("storage"), { key: "pi-gui.unread" }));
	};

	const stop = keepRead("a");
	otherWindowMarks("b", "a");
	assert.deepEqual(unread.read(), ["b"]);
	assert.equal(kept.get("pi-gui.unread"), '["b"]');

	stop();
	otherWindowMarks("b", "a");
	assert.equal(kept.get("pi-gui.unread"), '["b","a"]');
});
