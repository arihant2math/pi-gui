// A terminal: what is typed runs in a shell, and a page that attaches later is shown what was already written. A
// session's host reaches the session's terminals too.

import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { HostAnswer, HostAsks } from "../../src/protocol/host.ts";
import type { Page } from "../../src/server/page.ts";
import { Ptys } from "../../src/server/ptys.ts";
import { type Harness, start, writeSession } from "./harness.ts";

let server: Harness;
before(async () => {
	process.env.SHELL = "/bin/sh";
	server = await start((agentDir) => {
		writeSession(agentDir, { id: "hosted", cwd: "/projects/kernel", turns: [["Hello", "Hello."]] });
	});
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

test("a host opens, types into and reads its session's terminals by their numbers, and no other session's", async () => {
	const page = await server.connect();
	await page.call("sessions.open", { session: "hosted" });
	await page.pushed("session.event", ({ data }) => data.type === "snapshot");
	/** What the server answers the session's host, which says it as a notice. */
	const ask = async <M extends keyof HostAsks>(method: M, params: HostAsks[M]["params"]) => {
		await page.call("session.prompt", { session: "hosted", text: `/ask ${JSON.stringify({ method, params })}` });
		const { data } = await page.pushed("session.event", ({ data }) => data.type === "notify");
		const answer: HostAnswer = JSON.parse((data as { message: string }).message);
		return answer.ok ? (answer.result as HostAsks[M]["result"]) : Promise.reject(new Error(answer.error));
	};

	const opened = await ask("terminal.open", { cwd: server.workDir });
	assert.deepEqual([opened.number, opened.cwd], [1, server.workDir]);
	assert.deepEqual(await page.call("pty.list", { session: "hosted" }), [opened], "the pages list it too");
	assert.deepEqual(await ask("terminal.list", null), [opened]);

	await ask("terminal.write", { number: 1, data: "echo pi-$((6*7))\r" });
	let read = await ask("terminal.read", { number: 1 });
	while (!/pi-42/.test(read.data)) read = await ask("terminal.read", { number: 1 });
	assert.deepEqual([read.cols, read.rows, read.exited], [80, 24, undefined]);

	for (let count = 0; count < 2; count++)
		await page.call("pty.open", { cwd: server.workDir, cols: 80, rows: 24, session: "another" });
	await assert.rejects(ask("terminal.read", { number: 2 }), /This session has no terminal 2/);

	await page.call("pty.attach", { id: opened.id });
	await ask("terminal.write", { number: 1, data: "exit 7\r" });
	await page.pushed("pty.exit", ({ data }) => data.id === opened.id);
	assert.equal((await ask("terminal.read", { number: 1 })).exited, 7, "one that ended can still be read");
	await assert.rejects(ask("terminal.write", { number: 1, data: "\r" }), /Terminal 1's shell has ended/);
});

test("a program that floods waits for the page that follows it, not for one asleep or gone", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const ptys = new Ptys({ SHELL: "/bin/sh", PATH: "/usr/bin:/bin" }, () => {});
	t.after(() => ptys.closeAll());
	let sent = 0;
	let tail = "";
	const page: Page = {
		send(message) {
			if (!("event" in message) || message.event !== "pty.data") return;
			const { data } = message.data as { data: string };
			sent += data.length;
			tail = (tail + data).slice(-200);
		},
	};
	const { id } = ptys.open("/", 80, 24);
	ptys.attach(page, id);
	/** Lets the program write until nothing more comes for a while; what came. */
	const written = async () => {
		const before = sent;
		for (let last = -1; last !== sent; ) {
			last = sent;
			for (const until = performance.now() + 500; performance.now() < until; ) await new Promise(setImmediate);
		}
		return sent - before;
	};
	const between = (value: number, least: number, most: number) =>
		assert.ok(value >= least && value <= most, `${value} is not in ${least}..${most}`);

	ptys.write(id, "yes | head -c 4000000; echo all-$((6*7))\r");
	between(await written(), 256 * 1024, 400 * 1024);
	assert.equal(await written(), 0, "it waits");
	ptys.taken(page, 128 * 1024);
	between(await written(), 60 * 1024, 200 * 1024);

	t.mock.timers.tick(10_000);
	await written();
	assert.match(tail, /all-42/, "a page that takes nothing for long holds nothing");

	ptys.taken(page, sent);
	ptys.write(id, "yes | head -c 4000000; echo all-$((6*8))\r");
	between(await written(), 256 * 1024, 400 * 1024);
	ptys.drop(page);
	ptys.attach(page, id);
	between(await written(), 256 * 1024, 400 * 1024);

	ptys.write(id, "\x03");
	ptys.taken(page, sent);
	await written();
	ptys.write(id, "echo back-$((6*7))\r");
	await written();
	assert.match(tail, /back-42/, "Ctrl+C ends it");
});

test("a full-screen program that wrote more than is kept draws its screen again for a page that attaches", async () => {
	const page = await server.connect();
	const { id } = await page.call("pty.open", { cwd: server.workDir, cols: 80, rows: 24 });
	await page.call("pty.attach", { id });
	// It writes in two halves: it would wait for a page that is sent all of it and says it took nothing.
	const program = `const out = process.stdout;
		process.stdin.setRawMode(true);
		out.on("resize", () => out.write("rows=" + out.rows + ";"));
		out.write("\\x1b[?1049h" + "x".repeat(150000) + "◐");
		process.stdin.once("data", () => out.write("x".repeat(150000) + "●"));`;
	await writeFile(join(server.workDir, "tui.cjs"), program);
	await page.call("pty.write", { id, data: `"${process.execPath}" tui.cjs\r` });
	await page.pushed("pty.data", ({ data }) => data.id === id && data.data.includes("◐"));
	await page.call("pty.taken", { chars: 200_000 });
	await page.call("pty.write", { id, data: "\r" });
	await page.pushed("pty.data", ({ data }) => data.id === id && data.data.includes("●"));

	const late = await server.connect();
	const { data } = await late.call("pty.attach", { id });
	assert.match(data, /tui\.cjs[\s\S]*\x1b\[\?1049hx+◐x+●$/, "the shell's screen is kept too");
	await late.call("pty.resize", { id, cols: 80, rows: 24 });
	await late.pushed("pty.data", ({ data }) => data.id === id && data.data.includes("rows=24;"));
	await page.call("pty.close", { id });
});
