// Settling a session: kept beside pi's files, undone by a new message, and by nothing else.

import assert from "node:assert/strict";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { SettledMarks } from "../../src/server/settled-marks.ts";
import { type Client, type Harness, start, writeSession } from "./harness.ts";

const DAY = 24 * 3_600_000;
let server: Harness;
let page: Client;
let file: string;
before(async () => {
	server = await start((agentDir) => {
		file = writeSession(agentDir, { id: "alpha", cwd: "/projects/kernel", turns: [["Hello", "Hello."]] });
		writeSession(agentDir, { id: "beta", cwd: "/projects/kernel", turns: [["Hi", "Hi."]] });
	});
	page = await server.connect();
	while ((await page.call("sessions.list", null)).some((session) => session.messageCount === undefined))
		await page.pushed("sessions.changed");
});
after(() => server.close());

const read = async (id: string) => (await page.call("sessions.list", null)).find((session) => session.id === id);
const say = (at: number) => {
	const message = { role: "user", content: [{ type: "text", text: "More" }], timestamp: at };
	const line = { type: "message", id: `m${at}`, parentId: null, timestamp: new Date(at).toISOString(), message };
	appendFileSync(file, `${JSON.stringify(line)}\n`);
};

test("settling is told to every page, kept across servers, and leaves pi's file alone", async () => {
	const before = readFileSync(file, "utf8");
	const other = await server.connect();
	await page.call("sessions.settle", { session: "alpha", settled: true });
	const told = await other.pushed("sessions.changed", ({ data }) =>
		data.upserts.some((each) => each.id === "alpha" && each.settledAt !== undefined),
	);
	assert.equal(told.data.upserts.length, 1);
	other.close();
	assert.equal(readFileSync(file, "utf8"), before);
	const kept = new SettledMarks(join(server.agentDir, "pi-gui", "settled.json")).of("alpha", undefined);
	assert.ok(kept !== undefined && "settledAt" in kept);
});

test("a rename leaves it settled; a new message brings it back, for good", async () => {
	await page.call("sessions.rename", { session: "alpha", name: "Greeting" });
	assert.notEqual((await read("alpha"))?.settledAt, undefined);
	const at = Date.now() + 1000;
	say(at);
	await page.pushed("sessions.changed", ({ data }) => data.upserts.some((each) => each.activeAt === at));
	say(at + 5000);
	await page.pushed("sessions.changed", ({ data }) => data.upserts.some((each) => each.modifiedAt === at + 5000));
	const back = await read("alpha");
	assert.deepEqual([back?.settledAt, back?.activeAt], [undefined, at], "it keeps the place it came back to");
});

test("a message after more than a week of silence brings a session back too", async () => {
	const at = Date.now() + 9 * DAY;
	say(at);
	await page.pushed("sessions.changed", ({ data }) => data.upserts.some((each) => each.activeAt === at));
});

test("a session at work can't be settled, and one that is gone is refused in words", async () => {
	await page.call("sessions.open", { session: "beta" });
	await page.call("session.prompt", { session: "beta", text: "go" });
	await assert.rejects(page.call("sessions.settle", { session: "beta", settled: true }), /still at work/);
	await assert.rejects(page.call("sessions.settle", { session: "nobody", settled: true }), /isn't here any more/);
});

test("deleting a session forgets its mark", async () => {
	await page.call("sessions.delete", { session: "alpha" });
	const marks = readFileSync(join(server.agentDir, "pi-gui", "settled.json"), "utf8");
	assert.deepEqual(JSON.parse(marks), {});
});
