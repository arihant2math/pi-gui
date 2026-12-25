// Reduced motion turned on while an answer is written: what has arrived shows at once, in Chrome with a live session.
// Elanor's reveal follows the setting too, and would keep the rest of the text transparent until it is complete.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-reduced-motion-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	// Minutes of writing: the answer is never complete while the test looks.
	const text = "The cart adds its prices up, and an empty cart adds up to nothing. ".repeat(400);
	writeFileSync(script, JSON.stringify({ tokensPerSecond: 60, replies: [{ content: [{ type: "text", text }] }] }));
	execFileSync(process.execPath, ["scripts/build-web.ts"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_GUI_FAUX = script;
	process.env.PI_OFFLINE = "1";
	server = await startServer({ port: 0, webDir, hostEntry: join(root, "src/host/main.ts") });
	browser = await chromium.launch({ channel: "chrome" });
	page = await browser.newPage({ reducedMotion: "no-preference" });
	await page.addInitScript(() => sessionStorage.setItem("pi-gui.intro", "played"));
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

/** The answer's length so far, and how much of it is painted transparent. */
function answer(): Promise<{ length: number; hidden: number }> {
	return page.evaluate(() => {
		const hidden = [...(CSS.highlights.get("elanor-reveal-hidden") ?? [])].map((range) => String(range).length);
		const { length } = document.querySelector("[data-transcript-answer]")!.textContent!;
		return { length, hidden: hidden.reduce((sum, each) => sum + each, 0) };
	});
}

/** Waits until the answer is `length` characters long. */
async function written(length: number): Promise<void> {
	await page.waitForFunction(
		(length) => (document.querySelector("[data-transcript-answer]")?.textContent?.length ?? 0) >= length,
		length,
	);
}

test("reduced motion turned on during an answer shows what arrives at once", async () => {
	await page.locator("textarea, [contenteditable=true]").first().click();
	await page.keyboard.type("Look at the cart");
	await page.keyboard.press("Enter");
	await written(200);
	assert.equal(await page.locator("[data-transcript-answer] [data-revealing]").count(), 1, "it is being written in");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await written((await answer()).length + 300);
	assert.equal((await answer()).hidden, 0);
});
