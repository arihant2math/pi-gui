// Proves that the page runs all of pi's commands: every name in pi's own registry of built-in slash commands, and
// its hidden `/debug`, is a slash command the built page registers, or stands on the list of deliberate omissions
// below, and never both. The page is built and its registry read in Chrome from the fixture that lists it.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

/** pi's registry, from the file it lives in: the package exports no path to it. */
const { BUILTIN_SLASH_COMMANDS } = (await import(
	new URL("./core/slash-commands.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
)) as { BUILTIN_SLASH_COMMANDS: readonly { name: string }[] };

/** Commands of pi's the page leaves out on purpose, each with why. */
const OMITTED = new Map([
	[
		"bug",
		// It sends a report with the person's settings, and the transcript if they agree, to pi's developers. pi asks
		// in three steps drawn by its terminal components and builds and uploads the report with modules it doesn't
		// export; the page has no faithful way to ask those steps, and an upload can't be tried without sending one.
		"sends data to pi's developers; left to pi's terminal",
	],
]);

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-commands-"));
let server: RunningServer;
let registered: string[];

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	mkdirSync(agentDir);
	execFileSync(process.execPath, ["scripts/build-web.ts", "--fixtures"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_OFFLINE = "1";
	server = await startServer({ port: 0, webDir, hostEntry: join(root, "src/host/main.ts") });
	const browser = await chromium.launch({ channel: "chrome" });
	try {
		const page = await browser.newPage();
		// The launch address signs the browser in; the fixture page then loads like the app.
		await page.goto(server.url);
		await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent("builtin/slash commands")}`, server.url).href);
		await page.waitForSelector("[data-slash-command]");
		registered = await page
			.locator("[data-slash-command]")
			.evaluateAll((rows) => rows.map((row) => row.getAttribute("data-slash-command") ?? ""));
	} finally {
		await browser.close();
	}
});

after(async () => {
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("every built-in slash command of pi's is one of the page's, or is left out on purpose", () => {
	for (const name of [...BUILTIN_SLASH_COMMANDS.map((command) => command.name), "debug"]) {
		const handled = registered.filter((each) => each === name).length;
		const omitted = OMITTED.has(name) ? 1 : 0;
		assert.equal(handled + omitted, 1, `/${name}: registered ${handled} times, omitted ${omitted} times`);
	}
});

test("nothing is left out that pi doesn't have", () => {
	const known = new Set(BUILTIN_SLASH_COMMANDS.map((command) => command.name));
	assert.deepEqual(
		[...OMITTED.keys()].filter((name) => !known.has(name)),
		[],
	);
});
