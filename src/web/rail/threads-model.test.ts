// The thread list's sections and order.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionSummary } from "../../protocol/methods.ts";
import { railThreads, SETTLED, SETTLED_PAGE, type ThreadsInput } from "./threads-model.ts";

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function session(id: string, ago: number, more: Partial<SessionSummary> = {}): SessionSummary {
	return {
		id,
		file: `/sessions/${id}.jsonl`,
		cwd: "/code/a",
		name: id,
		firstMessage: undefined,
		createdAt: NOW - ago,
		modifiedAt: NOW - ago,
		messageCount: 2,
		parentFile: undefined,
		settledAt: undefined,
		activeAt: undefined,
		status: undefined,
		...more,
	};
}

function threads(sessions: SessionSummary[], more: Partial<ThreadsInput> = {}) {
	return railThreads({
		sessions,
		live: new Map(),
		unread: new Set(),
		selected: undefined,
		folds: {},
		shown: {},
		held: undefined,
		scope: undefined,
		now: NOW,
		...more,
	});
}

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

test("active sessions stand by when they were started or came back, not by their last message", () => {
	const list = threads([
		session("old-but-busy", 5 * DAY, { modifiedAt: NOW }),
		session("new", HOUR),
		session("back", 30 * DAY, { activeAt: NOW - 2 * HOUR }),
	]);
	assert.deepEqual(ids(list.active), ["new", "back", "old-but-busy"]);
});

test("a session is settled by hand or by a week of silence, last settled first", () => {
	const list = threads([
		session("week", 7 * DAY),
		session("longer", 7 * DAY + 1),
		session("by-hand", 2 * DAY, { settledAt: NOW - HOUR }),
	]);
	assert.deepEqual(ids(list.active), ["week"]);
	assert.deepEqual(ids(list.settled.rows), ["by-hand", "longer"]);
	assert.deepEqual([list.active[0]?.settle, list.settled.rows[0]?.settle], ["settle", "unsettle"]);
});

test("one that works or waits is active and can't be settled, by the page's own state first", () => {
	const list = threads([session("run", 9 * DAY, { settledAt: NOW }), session("ask", 9 * DAY, { status: "waiting" })], {
		live: new Map([["run", { status: "working" }]]),
	});
	assert.deepEqual(
		list.active.map((row) => [row.id, row.mark, row.settle]),
		[
			["run", "working", undefined],
			["ask", "waiting", undefined],
		],
	);
	assert.equal(list.settled.count, 0);
});

test("a scope keeps one project's sessions; one that has none any more shows all", () => {
	const sessions = [session("a", HOUR), session("b", DAY, { cwd: "/code/b" })];
	const scoped = threads(sessions, { scope: "/code/b" });
	assert.deepEqual([ids(scoped.active), scoped.scope?.name], [["b"], "b"]);
	assert.deepEqual(
		scoped.projects.map((project) => project.name),
		["a", "b"],
	);
	const gone = threads(sessions, { scope: "/code/gone" });
	assert.deepEqual([ids(gone.active), gone.scope], [["a", "b"], undefined]);
});

test("Settled shows a page, more on request, and always the selected session, unless folded", () => {
	const sessions = Array.from({ length: 25 }, (_, at) => session(`s${at}`, 10 * DAY + at));
	const first = threads(sessions).settled;
	assert.deepEqual([first.rows.length, first.more, first.count], [SETTLED_PAGE, 15, 25]);
	assert.equal(threads(sessions, { shown: { [SETTLED]: 20 } }).settled.more, 5);
	assert.equal(threads(sessions, { selected: "s17" }).settled.rows.at(-1)?.id, "s17");
	const folded = threads(sessions, { selected: "s17", folds: { [SETTLED]: true } }).settled;
	assert.deepEqual([folded.rows.length, folded.more, folded.count], [0, 0, 25]);
});

test("the row the person is at stays in its section, past the page and when its session comes back", () => {
	const old = Array.from({ length: SETTLED_PAGE }, (_, at) => session(`s${at}`, (8 + at) * DAY));
	const held = threads(old).settled.rows.at(-1);
	assert.equal(held?.id, "s9");
	const more = [...old, session("new", 7 * DAY + 1)];
	assert.equal(ids(threads(more).settled.rows).includes("s9"), false);
	assert.equal(ids(threads(more, { held }).settled.rows).at(-1), "s9");
	const back = more.map((each) => (each.id === "s9" ? { ...each, modifiedAt: NOW } : each));
	assert.deepEqual(ids(threads(back).active), ["s9"]);
	assert.deepEqual(ids(threads(back, { held }).active), []);
	assert.equal(ids(threads(back, { held }).settled.rows).includes("s9"), true);
});
