// A terminal: what is typed runs in a shell, and a page that attaches later is shown what was already written.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Harness, start } from "./harness.ts";

let server: Harness;
before(async () => {
	process.env.SHELL = "/bin/sh";
	server = await start();
});
after(() => server.close());

test("a pty echoes, replays on attach, and reports its end", async () => {
	const page = await server.connect();
	const { id } = await page.call("pty.open", { cwd: server.workDir, cols: 80, rows: 24 });
	await page.call("pty.attach", { id });
	await page.call("pty.write", { id, data: "echo pi-$((6*7)) in $PWD\r" });
	await page.pushed("pty.data", ({ data }) => data.id === id && /pi-42 in .*work/.test(data.data));

	const late = await server.connect();
	const replay = await late.call("pty.attach", { id });
	assert.match(replay.data, /pi-42 in .*work/);
	assert.equal(replay.exited, undefined);

	await page.call("pty.write", { id, data: "exit 7\r" });
	assert.equal((await late.pushed("pty.exit")).data.code, 7);
	assert.equal((await page.call("pty.attach", { id })).exited, 7);
	await page.call("pty.close", { id });
	await assert.rejects(page.call("pty.attach", { id }), /That terminal is closed/);
});

test("a session's terminals are numbered, listed for a page that comes later, and end with the session", async () => {
	const page = await server.connect();
	const open = () => page.call("pty.open", { cwd: server.workDir, cols: 80, rows: 24, session: "s1" });
	const [first, second] = [await open(), await open()];
	await page.call("pty.open", { cwd: server.workDir, cols: 80, rows: 24, session: "s2" });
	await page.call("pty.close", { id: first.id });
	const third = await open();

	const late = await server.connect();
	assert.deepEqual(await late.call("pty.list", { session: "s1" }), [
		{ id: second.id, number: 2, cwd: server.workDir },
		{ id: third.id, number: 1, cwd: server.workDir },
	]);
	assert.equal((await late.call("pty.list", { session: "s2" })).length, 1);

	const changed = () => late.pushed("pty.changed", ({ data }) => data.session === "s1");
	const fourth = await open();
	await changed();
	assert.equal((await late.call("pty.list", { session: "s1" })).length, 3, "a page hears of one another page opened");
	await page.call("pty.close", { id: fourth.id });
	await changed();
	assert.equal((await late.call("pty.list", { session: "s1" })).length, 2, "and of one it closed");

	await late.call("sessions.delete", { session: "s2" });
	assert.deepEqual(await late.call("pty.list", { session: "s2" }), [], "a deleted session's terminals end");
});
