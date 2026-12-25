// Whose keys they are when a session's agent asks something, in Chrome on the built page's fixtures: while the person is
// at something outside the session, the question waits without the focus, and takes it once they are done.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-request-focus-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

const CARD = "[data-request-card]";

/** Waits for the page's focus to be on the element `selector` names. */
async function focused(selector: string): Promise<void> {
	await page.waitForFunction((wanted) => document.activeElement?.matches(wanted), selector, { timeout: 10_000 });
}

/** Shows the session, the focus in its message. */
async function opens(): Promise<void> {
	const id = "frame/session, a request comes when told";
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent(id)}`, server.url).href);
	await page.locator("[data-session] [contenteditable=true]").first().click();
}

/** Has the session's agent ask, and waits for the question. */
async function asks(): Promise<void> {
	await page.evaluate(() => window.dispatchEvent(new Event("fixture-ask")));
	await page.locator(CARD).waitFor();
}

/** The question gets the focus and Escape answers it; the focus then goes to the element `selector` names. */
async function answered(selector: string): Promise<void> {
	await focused(CARD);
	await page.keyboard.press("Escape");
	await page.locator(CARD).waitFor({ state: "detached" });
	await focused(selector);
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

test("a question takes the focus from the message, and gives it back", async () => {
	await opens();
	await asks();
	await answered("[contenteditable=true]");
});

test("a question under the command menu leaves it the keys, and takes the focus as the menu closes", async () => {
	await opens();
	await page.keyboard.press("ControlOrMeta+k");
	await focused("[data-command-menu] input");
	await page.keyboard.type("se");
	await asks();
	await page.keyboard.type("ttings");
	assert.equal(await page.locator("[data-command-menu] input[role=combobox]").inputValue(), "settings");
	// Waiting, it already tells the notices where to stand.
	const room = () => document.documentElement.style.getPropertyValue("--request-block-size");
	assert.notEqual(await page.evaluate(room), "");
	await page.keyboard.press("Escape");
	await page.locator("[data-command-menu]").waitFor({ state: "detached" });
	await answered("[contenteditable=true]");
	assert.equal(await page.evaluate(room), "");
});

test("a question waits until a session's name is written in the rail", async () => {
	await opens();
	await page.locator("[data-rail-row]").first().click({ button: "right" });
	await page.getByRole("menuitem", { name: "Rename" }).click();
	await focused("[data-rail-rename]");
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.type("half");
	await asks();
	await page.keyboard.type(" name");
	assert.equal(await page.locator("[data-rail-rename]").inputValue(), "half name");
	await page.keyboard.press("Escape");
	await answered("[data-rail-row] a");
});

test("a question under a narrow window's rail takes the focus as the drawer closes", async () => {
	const size = page.viewportSize();
	await page.setViewportSize({ width: 400, height: 800 });
	try {
		await opens();
		await page.locator("[data-rail-open]").click();
		await page.waitForFunction(() => document.activeElement?.closest("[data-rail-drawer]"));
		await asks();
		await page.keyboard.press("Escape");
		await page.locator("[data-rail-drawer]").waitFor({ state: "hidden" });
		await answered("[data-rail-open]");
	} finally {
		if (size !== null) await page.setViewportSize(size);
	}
});
