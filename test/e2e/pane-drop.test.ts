// The drop preview of a dragged tab in Chrome, on the built page's fixtures: it covers the part of the pane the tab
// would take, however far the pane's view is scrolled.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-pane-drop-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

async function boxOf(element: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
	const box = await element.boundingBox();
	assert.ok(box);
	return box;
}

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
	// Low, so that Session info scrolls.
	page = await browser.newPage({ viewport: { width: 1500, height: 300 } });
	// The launch address signs the browser in; the fixture pages then load like the app.
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("the drop preview covers the half the tab would take over a scrolled pane", async () => {
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent("terminals/one")}`, server.url).href);
	await page.locator("[data-pane-group]:has([data-pane-tab=terminal]) [data-pane-add]").click();
	await page.locator("[data-pane-add-item=info]").click();
	const body = page.locator("[data-pane-body][data-pane=info]");
	await body.waitFor();
	await page.waitForFunction(() => {
		const info = document.querySelector("[data-pane-body][data-pane=info]");
		info?.scrollTo(0, info.scrollHeight);
		return info !== null && info.scrollTop > 0;
	});

	const tab = await boxOf(page.locator("[data-pane-tab=':conversation']"));
	const pane = await boxOf(body);
	await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
	await page.mouse.down();
	await page.mouse.move(pane.x + pane.width / 2, pane.y + pane.height - 4, { steps: 4 });
	const preview = page.locator("[data-drop=bottom]");
	await preview.waitFor();
	assert.deepEqual(await boxOf(preview), {
		x: pane.x,
		y: pane.y + pane.height / 2,
		width: pane.width,
		height: pane.height / 2,
	});
	await page.keyboard.press("Escape");
	await page.mouse.up();
});
