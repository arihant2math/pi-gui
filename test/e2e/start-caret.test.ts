// The start screen's caret in Chrome: words added while a session starts are kept, and once Settings that were opened
// meanwhile close, typing goes on after them.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-start-caret-"));
let server: RunningServer;
let browser: Browser;
let page: Page;
/** Lets the session the page asked for start. */
const started = Promise.withResolvers<void>();

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	mkdirSync(agentDir);
	execFileSync(process.execPath, ["scripts/build-web.ts"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_OFFLINE = "1";
	server = await startServer({ port: 0, webDir, hostEntry: join(root, "src/host/main.ts") });
	browser = await chromium.launch({ channel: "chrome" });
	page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	// The start is answered here, when the test says so: no host and no model take part.
	await page.routeWebSocket(/\/ws$/, (socket) => {
		const real = socket.connectToServer();
		socket.onMessage(async (data) => {
			const { id, method } = JSON.parse(data.toString());
			if (method !== "sessions.create" && method !== "session.prompt") return real.send(data);
			await started.promise;
			socket.send(JSON.stringify({ id, ok: true, result: { sessionId: "started" } }));
		});
	});
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("words kept while a session starts have the caret after them once Settings close", async () => {
	await page.goto(new URL(`/?folder=${encodeURIComponent(temp)}`, server.url).href);
	const field = page.locator("[data-message]");
	await field.click();
	await page.keyboard.type("Under");
	await page.keyboard.press("Enter");
	await page.keyboard.type(" kept words");
	// From the command menu, as the focus then comes back to the field by itself.
	await page.keyboard.press("ControlOrMeta+k");
	await page.keyboard.type("Settings");
	await page.getByRole("option", { name: "Settings" }).first().click();
	await page.waitForFunction(() => document.activeElement?.closest("[data-settings]"), undefined, { timeout: 10_000 });

	started.resolve();
	const kept = () => document.querySelector("[data-message]")?.textContent === "kept words";
	await page.waitForFunction(kept, undefined, { timeout: 10_000 });
	await page.keyboard.press("Escape");
	await page.waitForFunction(() => document.activeElement?.matches("[data-message]"), undefined, { timeout: 10_000 });
	await page.keyboard.type("X");
	assert.equal(await field.textContent(), "kept wordsX");
});
