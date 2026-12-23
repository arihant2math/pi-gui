import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionSummary } from "../../../protocol/methods.ts";
import { type ListOptions, listMatches, listSessions } from "./session-list.ts";

function session(id: string, modifiedAt: number, more: Partial<SessionSummary> = {}): SessionSummary {
	return {
		id,
		file: `/sessions/${id}.jsonl`,
		cwd: "/work/app",
		name: undefined,
		firstMessage: id,
		createdAt: 0,
		modifiedAt,
		messageCount: 1,
		parentFile: undefined,
		settledAt: undefined,
		activeAt: undefined,
		status: undefined,
		...more,
	};
}

const ALL: ListOptions = { scope: "all", named: false, sort: "recent", paths: false };
const ids = (listed: { session: SessionSummary; depth: number }[]) =>
	listed.map(({ session, depth }) => `${"  ".repeat(depth)}${session.id}`);

test("threaded puts forks under what they were forked from, the liveliest thread first", () => {
	const sessions = [
		session("old", 1),
		session("root", 2),
		session("fork", 9, { parentFile: "/sessions/root.jsonl" }),
		session("fork-of-fork", 3, { parentFile: "/sessions/fork.jsonl" }),
		session("orphan", 5, { parentFile: "/sessions/gone.jsonl" }),
	];
	assert.deepEqual(ids(listSessions(sessions, { ...ALL, sort: "threaded" }, undefined)), [
		"root",
		"  fork",
		"    fork-of-fork",
		"orphan",
		"old",
	]);
	assert.deepEqual(ids(listSessions(sessions, ALL, undefined)), ["fork", "orphan", "fork-of-fork", "root", "old"]);
});

test("a folder's scope and the named filter narrow the list", () => {
	const sessions = [
		session("here", 1),
		session("named", 2, { name: "Checkout" }),
		session("elsewhere", 3, { cwd: "/work/site", name: "Site" }),
	];
	assert.deepEqual(ids(listSessions(sessions, { ...ALL, scope: "folder" }, "/work/app")), ["named", "here"]);
	assert.deepEqual(ids(listSessions(sessions, { ...ALL, named: true }, "/work/app")), ["elsewhere", "named"]);
	// Without a folder to mean, "this folder" is every folder.
	assert.equal(listSessions(sessions, { ...ALL, scope: "folder" }, undefined).length, 3);
});

test("matches keep the server's rank unless the newest are wanted first", () => {
	const matches = [session("best", 1), session("newer", 5)].map((found) => ({ session: found, excerpt: undefined }));
	assert.deepEqual(ids(listMatches(matches, { ...ALL, sort: "relevance" })), ["best", "newer"]);
	assert.deepEqual(ids(listMatches(matches, { ...ALL, sort: "threaded" })), ["best", "newer"]);
	assert.deepEqual(ids(listMatches(matches, ALL)), ["newer", "best"]);
});
