// Enter held down in Chrome, on the built page's fixtures: pressed elsewhere, its repeats send nothing from a message
// field that got the focus meanwhile, as when the last question's card is answered.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-held-send-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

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
	browser = await chromium.launch({ channel: "chrome" });
	page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	// The launch address signs the browser in; the fixture pages then load like the app.
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("a held Enter's repeats leave the draft, and a new press sends it", async () => {
	await page.goto(new URL("/fixtures.html?show=conversation%2Fshort-exchange", server.url).href);
	const field = page.locator("[data-message]");
	await field.click();
	await page.keyboard.type("my draft");
	await field.evaluate((element) => (element as HTMLElement).blur());
	await page.keyboard.down("Enter");
	await field.focus();
	// Down again without an up: the key's repeats.
	for (let at = 0; at < 5; at++) await page.keyboard.down("Enter");
	await page.keyboard.up("Enter");
	assert.equal(await field.innerText(), "my draft");

	await page.keyboard.press("Enter");
	await page.waitForFunction(() => document.querySelector("[data-message]")?.textContent === "", undefined, {
		timeout: 10_000,
	});
});
