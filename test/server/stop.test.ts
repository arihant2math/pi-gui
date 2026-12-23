// `sessions.stop`, pi's `/quit` for one session: its host ends on request, the page is told without an error, and the
// session's file stays.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, test } from "node:test";
import { type Client, type Harness, start, writeSession } from "./harness.ts";

let server: Harness;
let page: Client;
let file: string;
before(async () => {
	server = await start((agentDir) => {
		file = writeSession(agentDir, { id: "one", cwd: "/projects/kernel", turns: [["Hello", "Hello."]] });
	});
	page = await server.connect();
});
after(() => server.close());

test("a stopped session's host ends without an error and its file stays", async () => {
	await page.call("sessions.open", { session: "one" });
	await page.pushed("session.event", ({ data }) => data.type === "snapshot");
	assert.equal(await page.call("sessions.stop", { session: "one" }), null);
	const closed = await page.pushed("session.closed");
	assert.equal(closed.session, "one");
	assert.equal(closed.data.error, undefined);
	assert.ok(existsSync(file));
	await assert.rejects(page.call("session.systemPrompt", { session: "one" }), /isn't open/);
});
