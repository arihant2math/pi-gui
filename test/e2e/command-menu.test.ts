// The command menu's highlight where a page's rows arrive after it opens, in Chrome on the built page's fixtures: the
// first row is highlighted as if it had been there from the start, so Enter and Tab act on it.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-menu-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

/** Shows the menu's fixture `id` and waits for its first row to be the highlighted one, which the field names. */
async function opens(id: string): Promise<void> {
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent(`command menu/${id}`)}`, server.url).href);
	const first = page.locator("[data-menu-row]").first();
	await first.and(page.locator("[data-highlighted]")).waitFor({ timeout: 10_000 });
	const field = page.locator("[data-command-menu] input[role=combobox]");
	assert.equal(await field.getAttribute("aria-activedescendant"), await first.getAttribute("id"));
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
	page = await browser.newPage();
	// The launch address signs the browser in; the fixture pages then load like the app.
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("Change folder highlights its first folder once they are listed, and Tab goes into it", async () => {
	await opens("change folder");
	await page.keyboard.press("Tab");
	await page.waitForFunction(
		() => document.querySelector<HTMLInputElement>("[data-command-menu] input")?.value !== "",
	);
});

test("a search the session page opens with highlights its first match, and Enter goes to it", async () => {
	await opens("switch session, searched");
	await page.keyboard.press("Enter");
	await page.locator("[data-command-menu]").waitFor({ state: "detached" });
});
