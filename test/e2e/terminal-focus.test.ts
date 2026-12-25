// A terminal's keys in Chrome, on the built page's fixtures: a terminal whose tab is split off goes on taking them in
// its new group, the pane that stays in the group it left is focused as any other, and a terminal shown by its tab or
// its key takes them from the pane that shared its group. And the field that takes them stays out of the mouse's way.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-terminal-focus-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

/** Waits for the page's focus to be on the element `selector` names. */
async function focused(selector: string): Promise<void> {
	await page.waitForFunction((wanted) => document.activeElement?.matches(wanted), selector, { timeout: 10_000 });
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
	page = await browser.newPage({ viewport: { width: 1500, height: 800 } });
	// The launch address signs the browser in; the fixture pages then load like the app.
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("a terminal split off keeps the keys, and the pane it left takes the focus itself", async () => {
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent("terminals/one")}`, server.url).href);
	const group = page.locator("[data-pane-group]:has([data-pane-tab=terminal])");
	await group.locator("[data-pane-add]").click();
	await page.locator("[data-pane-add-item=info]").click();
	await page.locator("[data-pane-tab=terminal]").click();
	await page.locator("[data-terminal-screen]:visible").click();
	await focused("[data-terminal-input]");

	await page.keyboard.press("ControlOrMeta+;");
	await page.keyboard.press("\\");
	await page.locator("[data-pane-body][data-pane=info]").waitFor();
	await focused("[data-pane-body][data-pane=terminal] [data-terminal-input]");

	await page.keyboard.press("ControlOrMeta+;");
	await page.keyboard.press("ArrowLeft");
	await focused("[data-pane-body][data-pane=info]");
	await page.keyboard.press("ControlOrMeta+;");
	await page.keyboard.press("ArrowRight");
	await focused("[data-terminal-input]");
	assert.equal(await page.locator("[data-pane-group]").count(), 3);
});

test("output is selected up to the cursor and from it, where the field stands", async () => {
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent("terminal/colours")}`, server.url).href);
	const screen = page.locator("[data-terminal-screen]");
	await screen.click();
	await focused("[data-terminal-input]");
	await page.keyboard.type("hello world");
	await screen.getByText("hello world").waitFor();
	const field = await page.locator("[data-terminal-input]").boundingBox();
	const cell = await screen.evaluate((element) => Number.parseFloat(element.style.getPropertyValue("--cell-width")));
	assert.ok(field);
	const y = field.y + field.height / 2;
	const cursor = field.x + field.width / 2;
	const start = field.x - "hello world".length * cell + 1;
	for (const [from, to] of [
		[start, cursor],
		[cursor, start],
	] as const) {
		await page.mouse.move(from, y);
		await page.mouse.down();
		await page.mouse.move(to, y, { steps: 5 });
		await page.mouse.up();
		assert.equal(await page.evaluate(() => getSelection()?.toString()), "hello world");
		// A click elsewhere ends the selection: a press on it would drag its text.
		await page.mouse.click(cursor, y + 100);
	}
});

// Fixtures of their own: each keeps its session's panes on the device.
for (const [fixture, pane] of [
	["terminals/several", "terminal"],
	["kernel/scripts", "kernel"],
] as const) {
	test(`the ${pane} pane switched to takes the keys from the body it shares with the pane before`, async () => {
		await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent(fixture)}`, server.url).href);
		await page.locator(`[data-pane-group]:has([data-pane-tab=${pane}]) [data-pane-add]`).click();
		await page.locator("[data-pane-add-item=info]").click();
		const pressInfo = async () => {
			await page.locator("[data-pane-tab=info]").click();
			const box = await page.locator("[data-pane-body][data-pane=info]").boundingBox();
			assert.ok(box);
			await page.mouse.click(box.x + box.width / 2, box.y + box.height - 8);
			await focused("[data-pane-body][data-pane=info]");
		};
		const input = `[data-pane-body][data-pane=${pane}] [data-terminal-input]`;
		await pressInfo();
		await page.locator(`[data-pane-tab=${pane}]`).click();
		await focused(input);

		await pressInfo();
		await page.keyboard.press("ControlOrMeta+;");
		await page.keyboard.press("]");
		await focused(input);
	});
}
