// The session index over fixture files: the list, the search with pi's syntax, renaming, and following the directory.

import assert from "node:assert/strict";
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { SessionIndex } from "../../src/server/session-index.ts";
import { type Client, type Harness, start, writeSession } from "./harness.ts";

let server: Harness;
let page: Client;
before(async () => {
	server = await start((agentDir) => {
		writeSession(agentDir, {
			id: "alpha",
			cwd: "/projects/kernel",
			name: "Scheduler rewrite",
			turns: [["Why does the run queue starve under load?", "The wake-up path takes the wrong lock first."]],
		});
		writeSession(agentDir, {
			id: "beta",
			cwd: "/projects/kernel",
			turns: [["Add a test for the page cache", "Done. The test covers eviction order."]],
		});
		writeSession(agentDir, {
			id: "gamma",
			cwd: "/projects/site",
			turns: [["Make the footer sticky", "It sticks now."]],
		});
	});
	page = await server.connect();
});
after(() => server.close());

/** Call until the index has read the files whole: the list answers from headers first. */
async function listed() {
	for (;;) {
		const sessions = await page.call("sessions.list", null);
		if (sessions.every((session) => session.messageCount !== undefined)) return sessions;
		await page.pushed("sessions.changed");
	}
}

test("sessions.list shows every file with what pi's own list shows of it", async () => {
	const sessions = await listed();
	assert.deepEqual(sessions.map((session) => session.id).sort(), ["alpha", "beta", "gamma"]);
	const alpha = sessions.find((session) => session.id === "alpha");
	assert.equal(alpha?.name, "Scheduler rewrite");
	assert.equal(alpha?.cwd, "/projects/kernel");
	assert.equal(alpha?.firstMessage, "Why does the run queue starve under load?");
	assert.equal(alpha?.messageCount, 2);
	assert.equal(alpha?.status, undefined);
	assert.deepEqual(await page.call("fs.recentFolders", null), [], "folders that do not exist are left out");
});

test("sessions.search matches names, folders and message text, with phrases and patterns", async () => {
	const ids = async (query: string, cwd?: string) =>
		(await page.call("sessions.search", { query, cwd })).map((match) => match.session.id);

	assert.deepEqual(await ids("scheduler"), ["alpha"], "a name");
	assert.deepEqual(await ids("eviction"), ["beta"], "a word of an answer");
	assert.deepEqual((await ids("kernel")).sort(), ["alpha", "beta"], "a folder");
	assert.deepEqual(await ids('"wrong lock"'), ["alpha"], "a phrase");
	assert.deepEqual(await ids('"lock wrong"'), [], "a phrase keeps its order");
	assert.deepEqual((await ids("re:st(arve|icky)")).sort(), ["alpha", "gamma"], "a pattern");
	assert.deepEqual(await ids("re:("), [], "a broken pattern matches nothing");
	assert.deepEqual(await ids("test", "/projects/site"), [], "one folder only");

	const [match] = await page.call("sessions.search", { query: "eviction" });
	assert.match(match?.excerpt ?? "", /test covers eviction order/);
});

test("sessions.rename appends the name to the file as pi does", async () => {
	const beta = (await listed()).find((session) => session.id === "beta");
	assert.ok(beta);
	await page.call("sessions.rename", { session: "beta", name: "Page cache test" });
	assert.equal(
		(await page.call("sessions.list", null)).find((session) => session.id === "beta")?.name,
		"Page cache test",
	);
	assert.match(readFileSync(beta.file, "utf8"), /"type":"session_info".*"name":"Page cache test"/);
});

test("a session file written by another pi appears in the list by itself", async () => {
	writeSession(server.agentDir, {
		id: "delta",
		cwd: "/projects/site",
		turns: [["Hello from the terminal", "Hello."]],
	});
	const change = await page.pushed("sessions.changed", ({ data }) => data.upserts.some(({ id }) => id === "delta"));
	assert.equal(change.data.upserts.find(({ id }) => id === "delta")?.firstMessage, "Hello from the terminal");
});

/** A session file and older copies of it, whose names sort before and after its own; the copies were made last. */
function writeTwin(agentDir: string): { file: string; copies: string[] } {
	const file = writeSession(agentDir, { id: "twin", cwd: "/projects/site", turns: [["First words", "Yes."]] });
	const copies = ["0.jsonl", "zeta.jsonl"].map((name) => join(dirname(file), name));
	for (const copy of copies) copyFileSync(file, copy);
	const timestamp = Date.now() + 1000;
	const message = { role: "user", content: [{ type: "text", text: "Newer words" }], timestamp };
	appendFileSync(file, `${JSON.stringify({ type: "message", id: "newer", parentId: null, message })}\n`);
	for (const copy of copies) utimesSync(copy, new Date(timestamp + 5000), new Date(timestamp + 5000));
	return { file, copies };
}

test("files with one id are one session, the last written, and deleting it leaves no older copy", async () => {
	const { file, copies } = writeTwin(server.agentDir);
	await page.pushed("sessions.changed", ({ data }) => data.upserts.some(({ messageCount }) => messageCount === 3));
	const twins = async () => (await listed()).filter(({ id }) => id === "twin");
	assert.deepEqual(
		(await twins()).map((session) => session.file),
		[file],
	);
	const found = await page.call("sessions.search", { query: '"First words"' });
	assert.deepEqual(
		found.map(({ session }) => session.file),
		[file],
	);

	await page.call("sessions.rename", { session: "twin", name: "The real one" });
	assert.match(readFileSync(file, "utf8"), /The real one/);
	for (const copy of copies) assert.doesNotMatch(readFileSync(copy, "utf8"), /The real one/);

	await page.call("sessions.delete", { session: "twin" });
	assert.deepEqual([file, ...copies].filter(existsSync), []);
	assert.deepEqual(await twins(), []);
});

test("which of the files with one id was written last is known as soon as the server starts", async () => {
	const agentDir = mkdtempSync(join(tmpdir(), "pi-gui-index-"));
	const { file, copies } = writeTwin(agentDir);
	const told: [string[], string[]][] = [];
	const index = new SessionIndex(join(agentDir, "sessions"), (upserts, removed) =>
		told.push([upserts.map((session) => session.file), removed]),
	);
	try {
		assert.equal(index.get("twin")?.file, file);
		assert.equal(index.files("twin")[0], file);
		await index.complete;
		assert.equal(index.get("twin")?.messageCount, 3);
		// A copy that goes away by itself takes nothing off the list; the last file does.
		told.length = 0;
		for (const gone of [...copies, file]) {
			rmSync(gone);
			await index.refresh(gone);
		}
		assert.deepEqual(told, [
			[[file], []],
			[[file], []],
			[[], ["twin"]],
		]);
	} finally {
		index.close();
		rmSync(agentDir, { recursive: true, force: true });
	}
});
