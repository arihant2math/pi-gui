// Waiting requests in Chrome, on the built page's fixtures. In a form of questions the arrow keys in the field under
// "Other" are the field's, and those on the options choose among them. Enter held down answers one question. Notices
// stand clear of a request's card.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";
import { SETTLES_AFTER } from "../../src/web/requests/own-clicks.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-form-"));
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

test("arrow keys in the field under Other leave the choice, and on the options they move it", async () => {
	await page.goto(new URL("/fixtures.html?show=requests%2Fform", server.url).href);
	const other = page.getByRole("radio", { name: "Other" });
	// A press on a card that has just appeared is ignored, so the click waits until the card has stood long enough.
	await other.waitFor();
	await page.waitForTimeout(SETTLES_AFTER);
	await other.click();
	const field = page.getByRole("textbox", { name: "Your answer" });
	await field.waitFor();
	/** Presses `key`, which leaves the choice, the text and the focus as they are. */
	const stays = async (key: string, text: string) => {
		await page.keyboard.press(key);
		assert.equal(await other.getAttribute("aria-checked"), "true", `${key} in "${text}"`);
		assert.equal(await field.inputValue(), text);
		assert.equal(await field.evaluate((element) => element === document.activeElement), true);
	};
	for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"]) await stays(key, "");
	await page.keyboard.type("my db");
	await stays("ArrowRight", "my db");
	await page.keyboard.press("Home");
	await stays("ArrowLeft", "my db");

	await other.focus();
	await page.keyboard.press("ArrowUp");
	assert.equal(await page.getByRole("radio", { name: "Production" }).getAttribute("aria-checked"), "true");
	await field.waitFor({ state: "detached" });
});

test("Enter held down on an answer doesn't answer the next question, and pressed afresh it does", async () => {
	await page.goto(new URL("/fixtures.html?show=requests%2Fstacked", server.url).href);
	await page.getByRole("button", { name: "Yes" }).focus();
	await page.keyboard.down("Enter");
	const input = page.locator("[data-request-card=input]");
	await input.waitFor();
	// Without an `up` between them, the later ones are the keyboard's repeats.
	await page.keyboard.down("Enter");
	await page.keyboard.down("Control");
	await page.keyboard.down("Enter");
	await page.keyboard.up("Control");
	await page.keyboard.up("Enter");
	await page.keyboard.type("v2.4.0");
	assert.equal(await input.getByRole("textbox").inputValue(), "v2.4.0");
	await page.keyboard.press("Enter");
	await page.locator("[data-request-card=form]").waitFor();
});

test("notices stand above a waiting request's card, and a tall card leaves them room", async () => {
	await page.setViewportSize({ width: 400, height: 500 });
	await page.goto(new URL("/fixtures.html?show=requests%2Fnotices", server.url).href);
	/** Waits until the notices end above the card, both inside the window. */
	const clear = () =>
		page.waitForFunction(() => {
			const notices = document.querySelector("[data-notices]")?.getBoundingClientRect();
			const card = document.querySelector("[data-request-card]")?.getBoundingClientRect();
			if (notices === undefined || card === undefined) return false;
			return notices.top >= 0 && notices.bottom <= card.top && card.bottom <= innerHeight;
		});
	await clear();
	// Under the pointer a notice stays, so the next card finds both.
	await page.locator("[data-notice]").first().hover();
	await page.keyboard.press("Escape");
	await page.locator("[data-request-card=form]").waitFor();
	await clear();
});

test("a long error with a detail shows three lines while a request waits", async () => {
	await page.setViewportSize({ width: 844, height: 390 });
	await page.goto(new URL("/fixtures.html?show=requests%2Fnotices%20long%20error", server.url).href);
	await page.locator("[data-request-card]").waitFor();
	const words = page.locator("[data-notice]").getByRole("button", { name: /^Provider said/ });
	const lines = await words.evaluate(
		(element) => element.clientHeight / parseFloat(getComputedStyle(element).lineHeight),
	);
	assert.ok(lines <= 3.01, `${lines} lines`);
});
