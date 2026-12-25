// A middle click pastes the selected text on Linux, in Chrome with a live session: into the message where the click is
// in its field, and nowhere from a control, though the caret stays in the message.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-middle-click-"));
const MIDDLE = { button: "middle" } as const;
// Only Linux has a selection that a middle click pastes.
const linux = { skip: process.platform !== "linux" };
let server: RunningServer;
let browser: Browser;
let page: Page;
let message: Locator;
let copy: Locator;

before(async () => {
	if (linux.skip) return;
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	writeFileSync(script, JSON.stringify({ replies: [{ content: [{ type: "text", text: "It adds up." }] }] }));
	execFileSync(process.execPath, ["scripts/build-web.ts"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_GUI_FAUX = script;
	process.env.PI_OFFLINE = "1";
	server = await startServer({ port: 0, webDir, hostEntry: join(root, "src/host/main.ts") });
	browser = await chromium.launch({ channel: "chrome" });
	page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	await page.addInitScript(() => sessionStorage.setItem("pi-gui.intro", "played"));
	await page.goto(server.url);
	message = page.locator("[data-composer-field] [contenteditable=true]");
	copy = page.getByRole("button", { name: "Copy answer" });
	await message.click();
	await page.keyboard.type("Does the cart add up?");
	await page.keyboard.press("Enter");
	await copy.waitFor();
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

/** What the message reads after `click`, with nothing in it before, the caret there and "SELECTED" selected last. */
async function messageAfter(click: () => Promise<void>): Promise<string> {
	await message.click();
	await page.keyboard.press("Control+a");
	await page.keyboard.type("SELECTED");
	await page.keyboard.press("Control+a");
	await page.waitForFunction(() => getSelection()?.toString() === "SELECTED");
	await page.keyboard.press("Backspace");
	await click();
	// Typed after the click, so a paste has come before it.
	await page.keyboard.type(".");
	await page.waitForFunction(() => document.querySelector("[data-composer-field]")?.textContent?.includes("."));
	return (await message.innerText()).trim();
}

test("a middle click in the message's field pastes the selected text", linux, async () => {
	assert.equal(await messageAfter(() => message.click(MIDDLE)), "SELECTED.");
});

test("a middle click on a control beside the message pastes nothing", linux, async () => {
	assert.equal(await messageAfter(() => copy.click(MIDDLE)), ".");
	assert.equal(await messageAfter(() => page.locator("[data-composer-attach]").click(MIDDLE)), ".");
});

test("a middle press on a control let go over the transcript pastes nothing", linux, async () => {
	const dragged = await messageAfter(async () => {
		await copy.hover();
		await page.mouse.down(MIDDLE);
		await page.getByText("It adds up.").hover();
		await page.mouse.up(MIDDLE);
	});
	assert.equal(dragged, ".");
});
