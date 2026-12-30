// This Mac staying awake: `caffeinate` runs while a session is at work or phone access is on, and on battery only
// where the person said so. Both programs of the system it uses are stood in for.

import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { AwayState } from "../../src/protocol/methods.ts";
import { type Client, type Harness, start, writeSession } from "./harness.ts";

let server: Harness;
let page: Client;
let power: string;
let held: string;
before(async () => {
	server = await start((agentDir) => {
		power = join(agentDir, "power");
		held = join(agentDir, "held");
		const programs = join(agentDir, "..", "bin");
		writeFileSync(power, "Now drawing from 'AC Power'");
		writeFileSync(join(programs, "pmset"), `#!/bin/sh\n/bin/cat "${power}"\n`, { mode: 0o755 });
		writeFileSync(join(programs, "caffeinate"), `#!/bin/sh\necho "$1" > "${held}"\nexec /bin/sleep 60\n`, {
			mode: 0o755,
		});
		writeSession(agentDir, { id: "one", cwd: agentDir, turns: [["Hello", "Hi"]] });
	});
	page = await server.connect();
});
after(async () => {
	page.close();
	await server.close();
});

const told = (where: (state: AwayState) => boolean) => page.pushed("away.changed", ({ data }) => where(data));

/** What `caffeinate` was started with last. */
async function flags(): Promise<string> {
	for (let tries = 0; !existsSync(held) && tries < 100; tries++)
		await new Promise((resolve) => setTimeout(resolve, 20));
	const flags = readFileSync(held, "utf8").trim();
	rmSync(held);
	return flags;
}

test("a session at work keeps this Mac awake until it is over", async () => {
	assert.equal((await page.call("away.state", null)).awake, false);
	await page.call("sessions.open", { session: "one" });
	await page.call("session.prompt", { session: "one", text: "Go" });
	await told((state) => state.awake);
	assert.equal(await flags(), "-i");

	await page.call("away.set", { display: true });
	await told((state) => state.awake && state.settings.display);
	assert.equal(await flags(), "-di");

	await page.call("away.set", { workHours: 1e-9 });
	await told((state) => !state.awake);
	await page.call("away.set", { workHours: 4 });
	await told((state) => state.awake);

	await page.call("sessions.stop", { session: "one" });
	await told((state) => !state.awake);
});

test("on battery phone access keeps it awake only when asked to, and ends by itself", async () => {
	writeFileSync(power, "Now drawing from 'Battery Power'");
	await assert.rejects(page.call("phone.pair", null), /Phone access is off/);
	await page.call("phone.allow", { battery: false });
	const { data } = await told((state) => state.access !== undefined);
	assert.equal(data.awake, false);
	assert.ok(data.access?.until && data.access.until > Date.now());
	assert.match((await page.call("phone.pair", null)).link, /^pigui:\/\/pair\?mac=[0-9a-f]{64}&secret=/);

	await page.call("phone.allow", { battery: true });
	await told((state) => state.awake);
	await page.call("away.set", { phoneHours: 1e-9 });
	await told((state) => state.access === undefined && !state.awake);
});

test("settings it can't take are refused, and its file is the person's alone", async () => {
	await assert.rejects(page.call("away.set", { workHours: 0 }), /Enter a number of hours up to 168\./);
	await assert.rejects(page.call("away.set", { nope: true } as object), /"nope" is not a setting/);
	assert.equal(statSync(join(server.agentDir, "pi-gui.json")).mode & 0o777, 0o600);
});
