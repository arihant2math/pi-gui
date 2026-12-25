// What the page holds of a session while its snapshots and events arrive in any order.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEvent, SessionSnapshot } from "../../protocol/session.ts";
import { activity, appended, chain, entries, events, snapshot, user } from "../conversation/fixtures/build.ts";
import type { Server } from "../transport/server.ts";
import { openAhead, openSessions } from "./open-sessions.ts";

const MAIN = snapshot("store", entries(user(1, "one")));
const SESSION = MAIN.sessionId;
const SIDE: SessionSnapshot = { ...MAIN, conversation: "side", entries: [], leafId: null, seq: 12 };

/** A server whose calls are answered by hand and whose events are pushed by hand. */
function fakeServer() {
	const calls: { method: string; resolve(result: unknown): void }[] = [];
	const handlers = new Map<string, (data: unknown, session: string) => void>();
	const server = {
		call: (method: string) => new Promise((resolve) => calls.push({ method, resolve })),
		on: (name: string, handler: (data: unknown, session: string) => void) => {
			handlers.set(name, handler);
			return () => {};
		},
	} as unknown as Server;
	return {
		server,
		push: (event: SessionEvent) => handlers.get("session.event")?.(event, SESSION),
		/** Tells that the session's host is gone. */
		closed: (error: string | undefined) => handlers.get("session.closed")?.({ error }, SESSION),
		/** Answers the oldest call of `method` still waiting. */
		async answer(method: string, result: unknown) {
			calls
				.splice(
					calls.findIndex((call) => call.method === method),
					1,
				)[0]
				?.resolve(result);
			await new Promise((resolve) => setImmediate(resolve));
		},
		waiting: () => calls.map((call) => call.method),
	};
}

/** The message entry that follows `snapshot`'s last, and the event that announces it. */
function next(from: SessionSnapshot, text: string) {
	const [entry] = chain(from.entries, user(2, text));
	return { id: entry?.id, event: events(from, appended(entry!))[0]! };
}

test("an event that arrives before its conversation's snapshot is applied after it", async () => {
	const { server, push, answer } = fakeServer();
	const store = openSessions(server);
	store.follow(SESSION);
	const early = next(MAIN, "two");
	push(early.event);
	await answer("sessions.open", MAIN);
	const main = store.read(SESSION)?.conversations.get("main");
	assert.equal(main?.entries.at(-1)?.id, early.id);
});

test("a session opened ahead is there to draw, and stays open while its screen follows it", async () => {
	const { server, answer, waiting } = fakeServer();
	const store = openSessions(server);
	const ahead = openAhead(store, SESSION);
	await answer("sessions.open", MAIN);
	const letGo = await ahead;
	assert.equal(store.read(SESSION)?.conversations.has("main"), true);
	const leave = store.follow(SESSION);
	letGo();
	assert.deepEqual(waiting(), []);
	leave();
	assert.deepEqual(waiting(), ["sessions.close"]);
});

test("the host's snapshot is not replaced by a file's read-only one that arrives after it", async () => {
	const { server, push, answer } = fakeServer();
	const store = openSessions(server);
	store.follow(SESSION);
	push({ conversation: "main", seq: MAIN.seq, type: "snapshot", snapshot: MAIN });
	await answer("sessions.open", { ...MAIN, live: false, seq: 0 });
	assert.equal(store.read(SESSION)?.conversations.get("main")?.live, true);
});

test("a session opened again asks for its other conversations anew: a new host numbers their events from one", async () => {
	const { server, push, answer, waiting } = fakeServer();
	const store = openSessions(server);
	store.follow(SESSION);
	await answer("sessions.open", MAIN);
	store.load(SESSION, "side");
	await answer("session.snapshot", SIDE);
	assert.equal(store.read(SESSION)?.conversations.get("side")?.seq, 12);

	store.reopen(SESSION);
	assert.equal(store.read(SESSION)?.conversations.has("side"), false);
	await answer("sessions.open", { ...MAIN, seq: 0 });
	store.load(SESSION, "side");
	const early = next({ ...SIDE, seq: 1 }, "side question");
	push(early.event);
	assert.deepEqual(waiting(), ["session.snapshot"]);
	await answer("session.snapshot", { ...SIDE, seq: 1 });
	assert.equal(store.read(SESSION)?.conversations.get("side")?.entries.at(-1)?.id, early.id);
});

test("a stopped session is back with the snapshot of the host another page started, and starts over from it", async () => {
	const { server, push, closed, answer } = fakeServer();
	const store = openSessions(server);
	store.follow(SESSION);
	await answer("sessions.open", MAIN);
	store.load(SESSION, "side");
	await answer("session.snapshot", SIDE);

	closed("The session's process ended (SIGKILL).");
	assert.equal(store.read(SESSION)?.status, "stopped");
	const again = { ...MAIN, seq: 0 };
	push({ conversation: "main", seq: 0, type: "snapshot", snapshot: again });
	const open = store.read(SESSION);
	assert.deepEqual(
		[open?.status, open?.error, [...(open?.conversations.keys() ?? [])]],
		["open", undefined, ["main"]],
	);
	const later = next(again, "two");
	push(later.event);
	assert.equal(store.read(SESSION)?.conversations.get("main")?.entries.at(-1)?.id, later.id);
});

test("with its host gone nothing goes on in any of a session's conversations, and what was queued stays", async () => {
	const { server, answer, closed } = fakeServer();
	const store = openSessions(server);
	store.follow(SESSION);
	const queue = { steering: ["and the tests"], followUp: [] };
	const state = { ...MAIN.state, activity: activity({ running: true }), queue };
	await answer("sessions.open", { ...MAIN, state });
	store.load(SESSION, "side");
	await answer("session.snapshot", { ...SIDE, state });
	closed("killed");
	const { status, conversations } = store.read(SESSION)!;
	assert.equal(status, "stopped");
	for (const id of ["main", "side"] as const) {
		assert.deepEqual(conversations.get(id)?.session.activity, activity({}));
		assert.deepEqual(conversations.get(id)?.session.queue, queue);
	}
});

test("a session is marked as working while the person's own command runs, as the host's index marks it", async () => {
	const { server, push, answer } = fakeServer();
	const store = openSessions(server);
	store.follow(SESSION);
	await answer("sessions.open", MAIN);
	const [starts, ends] = events(MAIN, { activity: activity({ bash: "make" }) }, { activity: activity({}) });
	push(starts!);
	assert.equal(store.statuses().get(SESSION)?.status, "working");
	push(ends!);
	assert.equal(store.statuses().get(SESSION)?.status, "idle");
});
