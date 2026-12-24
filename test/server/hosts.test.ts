// The host supervisor against a fake host: opening, relaying, pushes, an idle host, replacement, an unexpected exit,
// creation, import, deletion.

import assert from "node:assert/strict";
import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Client, type Harness, start, writeSession } from "./harness.ts";

let server: Harness;
let page: Client;
const files: Record<string, string> = {};
before(async () => {
	server = await start((agentDir) => {
		for (const id of ["one", "two", "three"]) {
			files[id] = writeSession(agentDir, { id, cwd: "/projects/kernel", turns: [["Hello", "Hello."]] });
		}
	});
	page = await server.connect();
});
after(() => server.close());

/** Open a session and wait until its host has answered the live snapshot. */
async function open(session: string) {
	const snapshot = await page.call("sessions.open", { session });
	const live = await page.pushed("session.event", ({ data }) => data.type === "snapshot");
	return { snapshot, live };
}

test("sessions.open answers the file's snapshot at once and the host's when it is ready", async () => {
	const { snapshot, live } = await open("one");
	assert.equal(snapshot.live, false);
	assert.equal(snapshot.entries.length, 2);
	assert.equal(live.session, "one");
	assert.ok(live.data.type === "snapshot" && live.data.snapshot.live);
});

test("a session request is relayed to the host, and what the host pushes reaches the pages that follow", async () => {
	assert.deepEqual(await page.call("session.systemPrompt", { session: "one" }), { text: "said by the fake host" });
	await assert.rejects(page.call("session.share", { session: "one" }), /The fake host has no such method/);
	await assert.rejects(page.call("session.systemPrompt", { session: "two" }), /That session isn't open/);

	const bystander = await server.connect();
	await page.call("session.prompt", { session: "one", text: "ping" });
	const event = await page.pushed("session.event", ({ data }) => data.type === "notify");
	assert.ok(event.data.type === "notify" && event.data.message === "ping");
	// What the host says of its session shows in the index, for every page.
	const working = ({ data }: { data: { upserts: { id: string; status?: string }[] } }) =>
		data.upserts.some(({ id, status }) => id === "one" && status === "working");
	await page.pushed("sessions.changed", working);
	await bystander.pushed("sessions.changed", working);

	// A page that follows the session too gets its pushes; one that stopped following does not.
	await bystander.call("sessions.open", { session: "one" });
	await page.call("sessions.close", { session: "one" });
	await bystander.call("session.prompt", { session: "one", text: "pong" });
	await bystander.pushed("session.event", ({ data }) => data.type === "notify" && data.message === "pong");
	await page.call("sessions.list", null);
	assert.deepEqual(page.received("session.event"), []);

	// With its last follower gone the host says it is idle and is stopped; the index shows the session at rest.
	page.forget();
	bystander.close();
	await page.pushed("sessions.changed", ({ data }) => data.upserts.some(({ id, status }) => id === "one" && !status));
	await assert.rejects(page.call("session.systemPrompt", { session: "one" }), /That session isn't open/);
});

test("what a page sends right after sessions.open finds the session's host", { timeout: 30_000 }, async () => {
	const hasty = await server.connect();
	const prompt = () => hasty.call("session.systemPrompt", { session: "one" });
	// None waits for the one before it to be answered.
	const sent = [hasty.call("sessions.open", { session: "one" }), prompt()] as const;
	assert.deepEqual((await Promise.all(sent))[1], { text: "said by the fake host" });
	await hasty.call("sessions.close", { session: "one" });
	const ended = async () => {
		while (await prompt().catch(() => undefined)) await new Promise((resolve) => setTimeout(resolve, 50));
	};
	await ended();

	// A close that overtook its open would leave a host that somebody seems to follow, and that never ends.
	await Promise.all([
		hasty.call("sessions.open", { session: "one" }),
		hasty.call("sessions.close", { session: "one" }),
	]);
	await ended();
	hasty.close();
});

test("a fork gets a host of its own beside the one of the session it was made from", async () => {
	await open("two");
	const forked = await page.call("session.fork", { session: "two", entryId: "e1", position: "before" });
	assert.deepEqual(forked, { cancelled: false, session: "two-fork", editorText: "Hello" });
	assert.equal((await page.call("sessions.open", { session: "two-fork" })).live, true);
	for (const session of ["two", "two-fork"]) {
		assert.deepEqual(await page.call("session.systemPrompt", { session }), { text: "said by the fake host" });
	}
	assert.deepEqual(page.received("session.replaced"), []);
});

test("a session replaced by a command moves the page that ran it; another page showing the session keeps it", async () => {
	const bystander = await server.connect();
	await bystander.call("sessions.open", { session: "two" });
	await page.call("session.prompt", { session: "two", text: "/switch" });
	const replaced = await page.pushed("session.replaced");
	assert.deepEqual([replaced.session, replaced.data.to], ["two", "two-switched"]);
	assert.deepEqual(await page.call("session.systemPrompt", { session: "two-switched" }), {
		text: "said by the fake host",
	});

	// The session is opened anew for the page that stayed: a live snapshot comes, and it answers again.
	const again = await bystander.pushed("session.event", ({ data }) => data.type === "snapshot");
	assert.equal(again.session, "two");
	assert.deepEqual(await bystander.call("session.systemPrompt", { session: "two" }), {
		text: "said by the fake host",
	});
	assert.deepEqual(bystander.received("session.replaced"), []);
	bystander.close();
});

test("a host that ends unexpectedly closes the session with its last words", async () => {
	await assert.rejects(page.call("session.reload", { session: "two-fork" }), /The session stopped/);
	const closed = await page.pushed("session.closed");
	assert.equal(closed.session, "two-fork");
	assert.match(closed.data.error ?? "", /the fake host fell over/);
});

test("a page left with a stopped session follows it again once another page starts it", async () => {
	const left = await server.connect();
	const gone = await server.connect();
	await open("two");
	for (const other of [left, gone]) await other.call("sessions.open", { session: "two" });
	await assert.rejects(page.call("session.reload", { session: "two" }), /The session stopped/);
	for (const each of [page, left, gone]) await each.pushed("session.closed");
	await gone.call("sessions.close", { session: "two" });
	for (const each of [page, left, gone]) each.forget();

	await open("two");
	const back = await left.pushed("session.event");
	assert.ok(back.session === "two" && back.data.type === "snapshot" && back.data.snapshot.live);
	await page.call("session.prompt", { session: "two", text: "ping" });
	await left.pushed("session.event", ({ data }) => data.type === "notify" && data.message === "ping");
	// One that went to something else meanwhile does not.
	await gone.call("sessions.list", null);
	assert.deepEqual(gone.received("session.event"), []);
	left.close();
	gone.close();
});

test("sessions.create starts a host in the folder and answers its live snapshot", async () => {
	const snapshot = await page.call("sessions.create", { cwd: server.workDir });
	assert.equal(snapshot.live, true);
	assert.equal(snapshot.sessionId, "made-by-the-fake-host");
	assert.match(snapshot.cwd, /work$/);
	assert.deepEqual(await page.call("session.systemPrompt", { session: snapshot.sessionId }), {
		text: "said by the fake host",
	});
});

test("sessions.import answers the session that is here, open or not, and starts no host for its copy", async () => {
	const copy = join(server.workDir, "copy.jsonl");
	copyFileSync(files.one as string, copy);
	assert.deepEqual(await page.call("sessions.import", { path: copy }), { session: "one", imported: false });
	await assert.rejects(page.call("session.systemPrompt", { session: "one" }), /That session isn't open/);
	await open("one");
	assert.deepEqual(await page.call("sessions.import", { path: copy }), { session: "one", imported: false });
});

test("a session imported twice at once comes in once", async () => {
	const elsewhere = writeSession(server.workDir, {
		id: "four",
		cwd: server.workDir,
		turns: [["Hello", "Hello."]],
	});
	const both = [1, 2].map(() => page.call("sessions.import", { path: elsewhere }));
	assert.deepEqual(await Promise.all(both), [
		{ session: "four", imported: true },
		{ session: "four", imported: false },
	]);
});

test("sessions.import names the folder that isn't here instead of importing, and takes only one that is", async () => {
	const path = writeSession(server.workDir, { id: "five", cwd: "/projects/kernel", turns: [["Hello", "Hello."]] });
	assert.deepEqual(await page.call("sessions.import", { path }), { folderGone: "/projects/kernel" });
	await assert.rejects(page.call("sessions.import", { path, cwd: "/nope" }), /That file or folder doesn't exist/);
	const { workDir: cwd } = server;
	assert.deepEqual(await page.call("sessions.import", { path, cwd }), { session: "five", imported: true });
});

test("sessions.delete stops the session's host, then removes its file", async () => {
	await open("three");
	await page.call("sessions.delete", { session: "three" });
	const closed = await page.pushed("session.closed", ({ session }) => session === "three");
	assert.equal(closed.data.error, undefined);
	assert.equal(existsSync(files.three as string), false);
	assert.equal(
		(await page.call("sessions.list", null)).some((session) => session.id === "three"),
		false,
	);
});
