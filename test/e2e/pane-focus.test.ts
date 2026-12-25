// The keyboard's focus stays in the conversation as the window crosses the phone's width and back, and as its tab moves
// to another group, in Chrome with a live session: the grid moves the conversation's element in the document, where the
// browser takes the focus off it.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-pane-focus-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	const text = "An empty cart adds up to nothing.";
	writeFileSync(script, JSON.stringify({ replies: [{ content: [{ type: "text", text }] }] }));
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
	await page.locator("[contenteditable=true]").click();
	await page.keyboard.type("How does the cart add up?");
	await page.keyboard.press("Enter");
	await page.getByText(text).waitFor();
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

/** Makes the window `width` wide and waits for the grid's `form` there. */
async function resize(width: number, form: "chips" | "splits"): Promise<void> {
	await page.setViewportSize({ width, height: 800 });
	await page.locator(`[data-pane-grid][data-form=${form}]`).waitFor();
}

test("the message keeps the focus and its caret as the window crosses the phone's width", async () => {
	const message = page.locator("[data-pane-grid] [contenteditable=true]");
	await message.click();
	await page.keyboard.type("half thought");
	for (let at = 0; at < "thought".length; at++) await page.keyboard.press("ArrowLeft");
	await resize(420, "chips");
	await page.keyboard.type("a ");
	await resize(1280, "splits");
	await page.keyboard.type("new ");
	assert.equal(await message.textContent(), "half a new thought");
});

test("Find keeps the focus as the window crosses the phone's width, and Escape closes it", async () => {
	await page.keyboard.press("ControlOrMeta+f");
	const field = page.locator("[data-transcript-find] input");
	await field.waitFor();
	await page.keyboard.type("ca");
	await resize(420, "chips");
	await page.keyboard.type("r");
	await resize(1280, "splits");
	await page.keyboard.type("t");
	assert.equal(await field.inputValue(), "cart");
	await page.keyboard.press("Escape");
	await field.waitFor({ state: "detached" });
});

test("the message keeps the focus and its caret as its tab moves to a later group and back", async () => {
	const message = page.locator("[data-pane-grid] [contenteditable=true]");
	const chat = page.locator("[data-pane-group]:has([contenteditable=true])");
	const tab = (view: string) => page.locator(`[data-pane-tab=${view}]`);
	// Session info and the conversation in the first group, the session tree in the second: both stay as it moves.
	for (const view of ["info", "tree"]) {
		await page.locator("[data-pane-add]").last().click();
		await page.locator(`[data-pane-add-item=${view}]`).click();
		await tab(view).waitFor();
	}
	await message.click();
	await page.keyboard.press("ControlOrMeta+;");
	await page.keyboard.press("Shift+ArrowRight");
	await chat.and(page.locator(":has([data-pane-tab=info])")).waitFor();
	await tab("tree").click();
	await page.keyboard.press("ControlOrMeta+;");
	await page.keyboard.press("\\");
	await page.locator("[data-pane-group]").nth(1).waitFor();
	await page.getByRole("tab", { name: "Chat" }).click();
	await message.click();
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.type("half thought");
	for (let at = 0; at < "thought".length; at++) await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("ControlOrMeta+;");
	await page.keyboard.press("Shift+ArrowRight");
	await chat.and(page.locator(":has([data-pane-tab=tree])")).waitFor();
	await page.keyboard.type("a ");
	await page.keyboard.press("ControlOrMeta+;");
	await page.keyboard.press("Shift+ArrowLeft");
	await chat.and(page.locator(":has([data-pane-tab=info])")).waitFor();
	await page.keyboard.type("new ");
	assert.equal(await message.textContent(), "half a new thought");
});
