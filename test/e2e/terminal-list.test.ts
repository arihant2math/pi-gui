// The Terminals pane's list by keyboard, in Chrome on the built page's fixtures: Enter and Space on a row show its
// terminal and give it the keys, as a click does; the keys of its × and of the question that asks stay theirs, also held
// down.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-terminals-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

const row = (number: number) => page.locator(`[data-terminals-item="pty-${number}"]`);

/** Waits until terminal `number` is the one that shows and has the keys. */
const typesInto = (number: number) =>
	page
		.locator(`[data-terminals-terminal="pty-${number}"]:not([hidden]) [data-terminal-input]:focus`)
		.waitFor({ state: "attached", timeout: 10_000 });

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

beforeEach(async () => {
	await page.goto(new URL("/fixtures.html?show=terminals%2Fseveral", server.url).href);
	await row(3).click();
	await typesInto(3);
});

test("Enter and Space on a row show its terminal and give it the keys", async () => {
	await row(3).focus();
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("Enter");
	await typesInto(1);
	await row(3).focus();
	await page.keyboard.press("Space");
	await typesInto(3);
	// The row of the terminal that shows already gives it the keys too.
	await row(3).focus();
	await page.keyboard.press("Enter");
	await typesInto(3);
});

test("The question a row's × asks keeps its keys and its clicks from the row", async () => {
	const question = page.locator("[data-confirm-popover]");
	const cancel = question.locator("[data-confirm-cancel]");
	const close = (number: number) => page.locator(`[data-terminals-close="pty-${number}"]`);
	const asked = () => cancel.and(page.locator(":focus")).waitFor({ timeout: 10_000 });
	const backTo = (number: number) => close(number).and(page.locator(":focus")).waitFor({ timeout: 10_000 });
	// About the terminal that shows: its words leave the focus in the question, and Cancel gives it back to the ×.
	await row(3).hover();
	await close(3).focus();
	await page.keyboard.press("Enter");
	await asked();
	await page.keyboard.press("Enter");
	await backTo(3);
	await close(3).click();
	await asked();
	await question.locator("h2").click();
	assert.equal(await question.evaluate((popup) => popup.contains(document.activeElement)), true);
	await cancel.click();
	await backTo(3);
	// About another one: Cancel doesn't show it.
	await row(1).hover();
	await close(1).click();
	await asked();
	await cancel.click();
	await question.waitFor({ state: "detached", timeout: 10_000 });
	assert.equal(await row(3).getAttribute("aria-current"), "page");
});

test("Enter held on the question's Cancel closes it once, and pressed anew it asks again", async () => {
	const cancel = page.locator("[data-confirm-cancel]:focus");
	await row(3).hover();
	const close = await page.locator('[data-terminals-close="pty-3"]').elementHandle();
	assert.ok(close);
	await close.focus();
	await page.keyboard.press("Enter");
	await cancel.waitFor({ timeout: 10_000 });
	await page.keyboard.down("Enter");
	await page.waitForFunction((element) => element === document.activeElement, close);
	// Each opening is counted: a repeat may open the question and the next one close it again.
	const openings = await close.evaluateHandle((element) => {
		const seen = { count: 0 };
		new MutationObserver(() => {
			if (element.getAttribute("aria-expanded") === "true") seen.count++;
		}).observe(element, { attributeFilter: ["aria-expanded"] });
		return seen;
	});
	// Down again without an up: the key's repeats.
	for (let at = 0; at < 5; at++) await page.keyboard.down("Enter");
	await page.keyboard.up("Enter");
	await page.locator("[data-confirm-popover]").waitFor({ state: "detached", timeout: 10_000 });
	assert.equal(await openings.evaluate((seen) => seen.count), 0);
	await page.keyboard.press("Enter");
	await cancel.waitFor({ timeout: 10_000 });
});

test("Closing a terminal from its row gives the keys to the one that shows then", async () => {
	const closes = async (number: number) => {
		await row(number).hover();
		await page.locator(`[data-terminals-close="pty-${number}"]`).click();
		await page.locator("[data-confirm-go]").click();
		await row(number).waitFor({ state: "detached", timeout: 10_000 });
	};
	await page.locator("[data-terminals-list] [data-terminals-new]").click();
	await typesInto(4);
	await closes(4);
	await typesInto(3);
	await closes(1);
	await typesInto(3);
});

test("Another terminal's question gives the focus back to its × with the pointer away from the row", async () => {
	const close = page.locator('[data-terminals-close="pty-1"]');
	const cancel = page.locator("[data-confirm-cancel]");
	for (const dismiss of [() => page.keyboard.press("Escape"), () => cancel.click()]) {
		await row(1).hover();
		await close.click();
		await cancel.and(page.locator(":focus")).waitFor({ timeout: 10_000 });
		await page.mouse.move(0, 0);
		await dismiss();
		await page.locator("[data-confirm-popover]").waitFor({ state: "detached", timeout: 10_000 });
		await close.and(page.locator(":focus")).waitFor({ timeout: 10_000 });
	}
	// The next question, asked while the last one still fades out, keeps the focus: in one go, as that is short.
	await row(1).hover();
	await close.click();
	await cancel.and(page.locator(":focus")).waitFor({ timeout: 10_000 });
	await page.evaluate(async () => {
		document.querySelector<HTMLElement>("[data-confirm-cancel]")?.click();
		await new Promise(requestAnimationFrame);
		document.querySelector<HTMLElement>('[data-terminals-close="pty-3"]')?.click();
	});
	const next = page.locator("[data-confirm-popover]");
	await next.filter({ hasText: "terminal 1" }).waitFor({ state: "detached", timeout: 10_000 });
	await next.filter({ hasText: "terminal 3" }).locator("[data-confirm-cancel]:focus").waitFor({ timeout: 10_000 });
});

test("Taking an ended terminal off the list gives the keys to the one that shows", async () => {
	await row(2).hover();
	await page.locator('[data-terminals-close="pty-2"]').click();
	await row(2).waitFor({ state: "detached", timeout: 10_000 });
	await typesInto(3);
});
