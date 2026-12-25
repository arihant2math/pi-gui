// A held key in Chrome, on the built page's fixtures: the Enter that opens a menu doesn't also take the item the focus
// lands on as the key repeats.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-held-key-"));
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

test("Enter held on a model's ⋯ opens its menu and takes nothing there, and a new press takes the item", async () => {
	await page.goto(new URL("/fixtures.html?show=settings%2Fmodels", server.url).href);
	// The default model, as the section says it at its top.
	const chosen = page.getByRole("listitem").filter({ hasText: "Default model" });
	const before = await chosen.innerText();
	const more = page.locator("[data-model-row]").filter({ hasNotText: "Default" }).first().getByRole("button", {
		name: "More for",
	});
	const item = page.getByRole("menuitem", { name: "Set as default" });
	await more.focus();
	await page.keyboard.down("Enter");
	await page.waitForFunction(() => document.activeElement?.matches("[role=menuitem]"), undefined, { timeout: 10_000 });
	// Down again without an up: the key's repeats.
	for (let at = 0; at < 5; at++) await page.keyboard.down("Enter");
	await page.keyboard.up("Enter");
	assert.equal(await item.evaluate((element) => element === document.activeElement), true);
	assert.equal(await chosen.innerText(), before);

	await page.keyboard.press("Enter");
	await item.waitFor({ state: "detached" });
	await page.waitForFunction(
		([element, was]) => (element as HTMLElement).innerText !== was,
		[await chosen.elementHandle(), before] as const,
		{ timeout: 10_000 },
	);
});
