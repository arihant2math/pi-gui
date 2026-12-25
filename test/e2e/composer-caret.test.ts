// A text longer than the message field put into it shows its end, where the caret is, in Chrome with a live session:
// Elanor's `focus` moves the caret there and scrolls nothing.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-composer-caret-"));
const long = Array.from({ length: 40 }, (_, at) => `line ${at + 1} of a long message`).join("\n");
let server: RunningServer;
let browser: Browser;
let page: Page;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	writeFileSync(script, JSON.stringify({ replies: [{ content: [{ type: "text", text: "Read it all." }] }] }));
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
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

/** Waits until the field has the caret at the end of the long text, and says whether the caret is in view. */
async function caretInView(): Promise<boolean> {
	await page.waitForFunction((length) => {
		const caret = getSelection();
		return document.activeElement?.matches("[data-message]") && caret?.focusOffset === length;
	}, long.length);
	return page.evaluate(() => {
		let scroller = document.activeElement!.parentElement!;
		while (!/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement!;
		const frame = scroller.getBoundingClientRect();
		const caret = getSelection()!.getRangeAt(0).getBoundingClientRect();
		return scroller.scrollHeight > scroller.clientHeight && caret.top >= frame.top && caret.bottom <= frame.bottom;
	});
}

test("a long message taken back to edit, and a long draft after a reload, show the caret at their end", async () => {
	await page.locator("[data-message]").click();
	await page.keyboard.insertText(long);
	await page.keyboard.press("Enter");
	await page.getByText("Read it all.").waitFor();
	await page.locator("[data-transcript-user]").hover();
	await page.locator('[data-transcript-user] [data-message-action="edit"]').click();
	await page.getByRole("button", { name: "No summary" }).click();
	assert.ok(await caretInView(), "after Edit and resend");

	// The draft is stored a moment after it changes.
	await page.waitForFunction(() => Object.values(localStorage).some((each) => each.includes("line 40 of")));
	await page.reload();
	assert.ok(await caretInView(), "after a reload");
});
