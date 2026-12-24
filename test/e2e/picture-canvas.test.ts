// A picture's canvas in Chrome, on the built page's fixtures: an SVG without a size of its own is fitted into the pane,
// and one with a size keeps it.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-picture-"));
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
	page = await browser.newPage();
	// The launch address signs the browser in; the fixture pages then load like the app.
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

/** The picture's box in the fixture `id`, and the room its pane has for it. */
async function boxes(id: string) {
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent(id)}`, server.url).href);
	const picture = page.locator("[data-canvas-picture] img");
	await picture.waitFor({ state: "attached" });
	return picture.evaluate((element) => {
		const pane = element.closest("[data-canvas-picture]") as HTMLElement;
		const { width, height } = element.getBoundingClientRect();
		const { paddingLeft, paddingRight } = getComputedStyle(pane);
		return {
			width,
			height,
			room: pane.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight),
		};
	});
}

test("an SVG with only a viewBox fills its pane, and one with a size is drawn at it", async () => {
	const unsized = await boxes("canvas/image without a size");
	assert.equal(unsized.width, unsized.room);
	assert.ok(unsized.height > 0);
	const { width, height } = await boxes("canvas/image");
	assert.deepEqual([width, height], [480, 300]);
});
