// The tree's text fields in Chrome, on the built page's fixtures: a label and a summary's instructions keep the keys
// that are the tree's commands beside them, as moving by a word (fold) and Ctrl+T (a filter). And a row's menu, which
// stays in sight while the agent writes on.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-tree-fields-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

/** The caret's place in the focused field, and the tree's filter. */
function field(): Promise<{ text: string; caret: number | null; filter: string | null | undefined }> {
	return page.evaluate(() => {
		const { value, selectionStart } = document.activeElement as HTMLInputElement;
		const filter = document.querySelector("[data-tree-filter]")?.getAttribute("data-tree-filter");
		return { text: value, caret: selectionStart, filter };
	});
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
	page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	// The launch address signs the browser in; the fixture pages then load like the app.
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("the fixture of a label being edited shows its field, with the focus", async () => {
	const fixture = "tree/a label being edited";
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent(fixture)}`, server.url).href);
	// The menu the field was opened from is gone: nothing takes the focus from it any more.
	await page.locator("[data-tree-label-field]").waitFor();
	await page.locator("[data-tree-menu]").waitFor({ state: "detached" });
	await page.locator("[data-tree-label-field]:focus").waitFor({ timeout: 5000 });
});

const fields = [
	{
		name: "a label",
		fixture: "tree/several branches",
		selector: "[data-tree-label-field]",
		open: () => page.locator("[data-tree-rows]").press("Shift+L"),
	},
	{
		name: "a summary's instructions",
		fixture: "tree/the summary question, with instructions",
		selector: "[data-tree-question] textarea",
	},
];
for (const { name, fixture, selector, open } of fields) {
	test(`${name}: the keys edit the text there, and are the tree's again outside it`, async () => {
		await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent(fixture)}`, server.url).href);
		await open?.();
		await page.locator(selector).fill("Look Twice");
		const list = page.locator("[data-tree-rows]");
		const row = await list.getAttribute("aria-activedescendant");

		await page.keyboard.press("End");
		await page.keyboard.press(process.platform === "darwin" ? "Alt+ArrowLeft" : "Control+ArrowLeft");
		assert.deepEqual(await field(), { text: "Look Twice", caret: 5, filter: "default" });
		assert.equal(await list.getAttribute("aria-activedescendant"), row);
		await page.keyboard.press("Control+t");
		assert.deepEqual(await field(), { text: "Look Twice", caret: 5, filter: "default" });

		await list.focus();
		await page.keyboard.press("Control+t");
		await page.locator('[data-tree-filter="no-tools"]').waitFor();
	});
}

test("a row's menu stays in sight when the agent writes an entry", async () => {
	const fixture = "tree/the row menu while the agent writes";
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent(fixture)}`, server.url).href);
	const written = page.locator("[data-tree-row]", { hasText: "One more look at the totals." });
	await written.waitFor({ state: "attached" });
	// The tree is taller than the window, or there was nothing to lose from sight.
	assert.ok(((await written.boundingBox())?.y ?? 0) > 800);
	const menu = await page.locator('[data-tree-act="copy"]').boundingBox();
	assert.ok(menu !== null && menu.y > 0 && menu.y < 800, `the menu is at ${menu?.y}`);
});
