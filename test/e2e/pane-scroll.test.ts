// A reader keeps their place in the conversation as the pane grid splits around it and closes again, in Chrome with a
// live session: the grid moves the conversation's element in the document, where the browser forgets how far it scrolled.
// And they keep it as the pane's width changes alone, which wraps the text above them anew.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-pane-scroll-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	const words = "The cart adds its prices up, and an empty cart adds up to nothing. ".repeat(3);
	const text = Array.from({ length: 40 }, (_, at) => `Paragraph ${at + 1}. ${words}`).join("\n\n");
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
	// Narrow enough for the text to wrap anew beside a pane.
	page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
	await page.addInitScript(() => sessionStorage.setItem("pi-gui.intro", "played"));
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

/** The first paragraph in view, and the text's width. */
function reading(): Promise<{ paragraph: string; width: number }> {
	return page.evaluate(() => {
		const scroller = document.querySelector("[data-transcript-scroller]")!;
		const edge = scroller.getBoundingClientRect().top;
		const first = [...scroller.querySelectorAll("p")].find((each) => each.getBoundingClientRect().bottom > edge)!;
		return { paragraph: first.textContent!.split(".")[0]!, width: first.getBoundingClientRect().width };
	});
}

/** Waits until two frames have been drawn. */
async function frames(): Promise<void> {
	await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/** Waits until the grid has `count` groups and two frames have been drawn since. */
async function groups(count: number): Promise<void> {
	await page.waitForFunction((count) => document.querySelectorAll("[data-pane-group]").length === count, count);
	await frames();
}

async function send(text: string): Promise<void> {
	await page.locator("textarea, [contenteditable=true]").first().click();
	await page.keyboard.type(text);
	await page.keyboard.press("Enter");
}

test("a reader up in the conversation stays at their row as the first pane opens beside it and closes", async () => {
	await send("How does the cart add up?");
	await page.getByText("Paragraph 40.").waitFor();
	const scroller = page.locator("[data-transcript-scroller]");
	await scroller.hover();
	await page.mouse.wheel(0, -1200);
	await page.locator("[data-transcript-to-end][data-shown]").waitFor();
	// The wheel's scroll has come to rest: the same place for some frames.
	await page.waitForFunction(() => {
		const { scrollTop } = document.querySelector("[data-transcript-scroller]")!;
		const seen = window as unknown as { at?: number; still?: number };
		seen.still = seen.at === scrollTop ? (seen.still ?? 0) + 1 : 0;
		seen.at = scrollTop;
		return seen.still > 20;
	});
	const before = await reading();
	assert.notEqual(before.paragraph, "Paragraph 1");

	await send("/session");
	await groups(2);
	const beside = await reading();
	assert.ok(beside.width < before.width, "the text wraps anew beside the pane");
	assert.equal(beside.paragraph, before.paragraph);

	const pane = page.locator("[data-pane-group]:not(:has([data-transcript-scroller])) [role=tab]");
	await pane.click({ button: "middle" });
	await groups(1);
	assert.deepEqual(await reading(), before);
});

test("they stay at their row as the pane is zoomed and back, and in the phone's form", async () => {
	await send("/session");
	await groups(2);
	const beside = await reading();
	assert.notEqual(beside.paragraph, "Paragraph 1");

	await page.getByRole("tab", { name: "Chat" }).click();
	const zoom = async () => {
		await page.keyboard.press("Control+;");
		await page.keyboard.press("z");
	};
	await zoom();
	await page.locator("[data-pane-group][data-zoomed]").waitFor();
	await frames();
	const zoomed = await reading();
	assert.ok(zoomed.width > beside.width, "the text wraps anew in the zoomed pane");
	assert.equal(zoomed.paragraph, beside.paragraph);

	await page.setViewportSize({ width: 500, height: 800 });
	await frames();
	const phone = await reading();
	assert.ok(phone.width < zoomed.width, "the text wraps anew in the phone's form");
	assert.equal(phone.paragraph, beside.paragraph);

	await page.setViewportSize({ width: 1000, height: 800 });
	await zoom();
	await page.locator("[data-pane-group][data-zoomed]").waitFor({ state: "detached" });
	await frames();
	assert.deepEqual(await reading(), beside);
});
