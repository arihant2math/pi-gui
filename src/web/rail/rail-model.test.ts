// The rail's grouping and order.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionSummary } from "../../protocol/methods.ts";
import { KeptValues } from "../conversation/model/kept.ts";
import { FIRST_PAGE, folderNames, keptProject, type RailInput, railProjects, railRecent } from "./rail-model.ts";

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

function session(id: string, cwd: string, hoursAgo: number, more: Partial<SessionSummary> = {}): SessionSummary {
	return {
		id,
		file: `/sessions/${id}.jsonl`,
		cwd,
		name: undefined,
		firstMessage: `message of ${id}`,
		createdAt: NOW - hoursAgo * HOUR,
		modifiedAt: NOW - hoursAgo * HOUR,
		messageCount: 2,
		parentFile: undefined,
		settledAt: undefined,
		activeAt: undefined,
		status: undefined,
		...more,
	};
}

function input(sessions: SessionSummary[], more: Partial<RailInput> = {}): RailInput {
	return {
		sessions,
		live: new Map(),
		unread: new Set(),
		selected: undefined,
		folds: { "/code/a": false, "/code/b": false },
		shown: {},
		held: undefined,
		...more,
	};
}

test("projects stand by their latest activity, their sessions newest first", () => {
	const projects = railProjects(
		input([session("a1", "/code/a", 5), session("b1", "/code/b", 1), session("a2", "/code/a", 3)]),
	);
	assert.deepEqual(
		projects.map((project) => [project.name, project.rows.map((row) => row.id)]),
		[
			["b", ["b1"]],
			["a", ["a2", "a1"]],
		],
	);
});

test("a fork sits under the session it came from, and brings it up with it", () => {
	const projects = railProjects(
		input([
			session("old", "/code/a", 9),
			session("mid", "/code/a", 5),
			session("fork", "/code/a", 1, { parentFile: "/sessions/old.jsonl" }),
			session("stray", "/code/a", 2, { parentFile: "/sessions/gone.jsonl" }),
		]),
	);
	assert.deepEqual(
		projects[0]?.rows.map((row) => [row.id, row.depth]),
		[
			["old", 0],
			["fork", 1],
			["stray", 0],
			["mid", 0],
		],
	);
});

test("a project shows its newest five, more on request, and always the selected session", () => {
	const sessions = Array.from({ length: 12 }, (_, at) => session(`s${at}`, "/code/a", at));
	const first = railProjects(input(sessions))[0];
	assert.equal(first?.rows.length, FIRST_PAGE);
	assert.equal(first?.more, 7);
	assert.equal(railProjects(input(sessions, { shown: { "/code/a": 15 } }))[0]?.more, 0);
	const selected = railProjects(input(sessions, { selected: "s8" }))[0];
	assert.equal(selected?.rows.at(-1)?.id, "s8");
	assert.equal(selected?.more, 3);
});

test("a project starts folded, even with the selected session in it, until the person opens it; Recent starts open", () => {
	const sessions = [session("new", "/code/a", 1), session("old", "/code/b", 24 * 30)];
	const folded = (more: Partial<RailInput>) => railProjects(input(sessions, more)).map((project) => project.folded);
	assert.deepEqual(folded({ folds: {} }), [true, true]);
	assert.deepEqual(folded({ folds: {}, selected: "new" }), [true, true]);
	assert.deepEqual(folded({ folds: { "/code/b": false } }), [true, false]);
	assert.equal(railRecent(input(sessions)).folded, false);
});

test("a row says what wants the person: the page's own state first, unread only while not shown", () => {
	const sessions = [
		session("run", "/code/a", 1, { status: "idle" }),
		session("read", "/code/a", 2),
		session("seen", "/code/a", 3),
	];
	const rows = railProjects(
		input(sessions, {
			live: new Map([["run", { status: "working" }]]),
			unread: new Set(["read", "seen"]),
			selected: "seen",
		}),
	)[0]?.rows;
	assert.deepEqual(
		rows?.map((row) => [row.name, row.mark]),
		[
			["message of run", "working"],
			["message of read", "unread"],
			["message of seen", "idle"],
		],
	);
});

test("Recent holds the newest five of all projects, and any older one that is working or wants the person", () => {
	const sessions = [
		...Array.from({ length: 7 }, (_, at) => session(`s${at}`, at % 2 === 0 ? "/code/a" : "/code/b", at)),
		session("run", "/code/a", 50),
		session("read", "/code/b", 40),
		session("quiet", "/code/b", 45),
	];
	const more = { live: new Map([["run", { status: "working" as const }]]), unread: new Set(["read"]) };
	const recent = railRecent(input(sessions, more));
	assert.deepEqual(
		recent.rows.map((row) => row.id),
		["s0", "s1", "s2", "s3", "s4", "read", "run"],
	);
	assert.deepEqual([recent.rows[1]?.key, recent.rows[1]?.project], ["recent:s1", "b"]);
	const folded = railRecent(input(sessions, { ...more, folds: { recent: true } }));
	assert.deepEqual([folded.rows.length, folded.mark], [0, "unread"]);
});

test("a folder is named by its last part, with enough of its parents to tell two apart", () => {
	const names = folderNames(["/Users/ann/code/app", "/Users/ann/work/app", "/Users/ann/code/site", "/"]);
	assert.deepEqual([...names.values()], ["code/app", "work/app", "site", "/"]);
	// Parents that are the same too, a folder that is the whole end of another, and one named twice.
	const deeper = folderNames(["/a/x/app", "/b/x/app", "/x/app", "/a/y", "/a/y"]);
	assert.deepEqual([...deeper.values()], ["a/x/app", "b/x/app", "x/app", "y"]);
});

test("the row the person is at stays where it stands when newer sessions push it out or its folder changes", () => {
	const sessions = Array.from({ length: 6 }, (_, at) => session(`s${at}`, "/code/a", at + 1));
	const ids = (rows: { id: string }[] | undefined) => rows?.map((row) => row.id);
	const newer = [session("new", "/code/a", 0), ...sessions];

	const recent = railRecent(input(sessions)).rows[4];
	assert.equal(recent?.id, "s4");
	assert.deepEqual(ids(railRecent(input(newer)).rows), ["new", "s0", "s1", "s2", "s3"]);
	assert.deepEqual(ids(railRecent(input(newer, { held: recent })).rows), ["new", "s0", "s1", "s2", "s3", "s4"]);
	assert.equal(railProjects(input(newer, { held: recent }))[0]?.rows.length, FIRST_PAGE);

	const held = railProjects(input(sessions))[0]?.rows[4];
	const moved = newer.map((each) => (each.id === "s4" ? { ...each, cwd: "/code/b" } : each));
	for (const list of [newer, moved]) {
		const projects = railProjects(input(list, { held }));
		assert.deepEqual(
			projects.map((project) => [project.cwd, ids(project.rows)]),
			[["/code/a", ["new", "s0", "s1", "s2", "s3", "s4"]]],
		);
	}
	assert.deepEqual(ids(railProjects(input(moved)).find((project) => project.cwd === "/code/b")?.rows), ["s4"]);
});

test("what a session's change leaves as it was keeps its objects: every other project, and its own project's rows", () => {
	const kept = new KeptValues();
	const pass = (sessions: SessionSummary[]) => {
		const projects = railProjects(input(sessions)).map((project) => keptProject(project, kept));
		kept.sweep();
		return new Map(projects.map((project) => [project.cwd, project]));
	};
	const still = [session("a1", "/code/a", 1), session("b1", "/code/b", 3), session("c1", "/code/c", 4)];
	const before = pass([...still, session("a2", "/code/a", 2)]);
	const moved = [...still, session("a2", "/code/a", 0)];
	const after = pass(moved);
	assert.equal(after.get("/code/b"), before.get("/code/b"));
	assert.equal(after.get("/code/c"), before.get("/code/c"));
	assert.notEqual(after.get("/code/a"), before.get("/code/a"));
	assert.deepEqual([...after.values()], railProjects(input(moved)));
	assert.equal(after.get("/code/a")?.rows[1], before.get("/code/a")?.rows[0]);
});
