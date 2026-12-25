// What is sent in the composer while an opened session's process still starts, in Chrome on the built page: it goes
// once the session is live. The process waits for a file here, so the page is always the faster one.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-composer-early-"));
const sessions = join(temp, "agent", "sessions", "--project--");
const goes = join(temp, "goes");
let server: RunningServer;
let browser: Browser;
let page: Page;
let opened = 0;
/** The messages the page sent the session, in this test. */
let prompts: { text: string; images?: unknown[] }[] = [];

before(async () => {
	const webDir = join(temp, "web");
	mkdirSync(sessions, { recursive: true });
	execFileSync(process.execPath, ["scripts/build-web.ts"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	const hostEntry = join(temp, "host.ts");
	writeFileSync(
		hostEntry,
		`import { existsSync } from "node:fs";
while (!existsSync(${JSON.stringify(goes)})) await new Promise((resolve) => setTimeout(resolve, 50));
await import(${JSON.stringify(pathToFileURL(join(root, "src/host/main.ts")).href)});
`,
	);
	process.env.PI_CODING_AGENT_DIR = join(temp, "agent");
	process.env.PI_OFFLINE = "1";
	server = await startServer({ port: 0, webDir, hostEntry });
	browser = await chromium.launch({ channel: "chrome" });
	page = await browser.newPage();
	await page.addInitScript(() => sessionStorage.setItem("pi-gui.intro", "played"));
	page.on("websocket", (socket) =>
		socket.on("framesent", ({ payload }) => {
			const { method, params } = JSON.parse(String(payload));
			if (method === "session.prompt") prompts.push(params);
		}),
	);
	// The launch address signs the browser in.
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

// Each test has a session of its own, whose process hasn't started.
beforeEach(async () => {
	rmSync(goes, { force: true });
	prompts = [];
	const id = `00000000-0000-4000-8000-00000000000${++opened}`;
	const timestamp = new Date().toISOString();
	const message = { role: "user", content: "Hello", timestamp: Date.now() };
	const lines = [
		{ type: "session", version: 3, id, timestamp, cwd: temp },
		{ type: "message", id: "aaaaaaaa", parentId: null, timestamp, message },
	];
	writeFileSync(join(sessions, `${id}.jsonl`), lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
	await page.goto(new URL(`/s/${id}`, server.url).href);
	await page.locator("[data-message]").click();
});

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const remove = (name: string) => page.getByRole("button", { name: `Remove ${name}` });
/** Attaches a picture and goes back to the text. */
async function attach(name: string): Promise<void> {
	const buffer = Buffer.from(PNG, "base64");
	await page.locator("input[type=file]").setInputFiles({ name, mimeType: "image/png", buffer });
	await remove(name).waitFor();
	await page.locator("[data-message]").click();
}

const live = () => writeFileSync(goes, "");
const field = () => page.locator("[data-message]").innerText();
const fieldIs = (text: string) =>
	page.waitForFunction((wanted) => document.querySelector("[data-message]")?.textContent === wanted, text);

test("a command of the page runs once the session is live", async () => {
	await page.keyboard.type("/tree");
	await page.locator("[data-suggestions]").waitFor();
	await page.keyboard.press("Enter");
	assert.equal((await field()).trim(), "/tree");
	live();
	await page.locator("[data-tree-rows]").waitFor();
	await fieldIs("");
});

test("what is written after it stays in the field", async () => {
	await page.keyboard.type("!echo first");
	await page.keyboard.press("Enter");
	await page.keyboard.type(" and second");
	live();
	await fieldIs("and second");
	await page.keyboard.type(" and third");
	assert.equal(await field(), "and second and third");
});

test("words changed since are not sent", async () => {
	await page.keyboard.type("!echo first");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Backspace");
	live();
	await page.locator("[data-composer-send]:enabled").waitFor();
	assert.equal(await field(), "!echo firs");
});

test("Enter with nothing written sends nothing, also when a picture is attached since", async () => {
	await page.keyboard.press("Enter");
	await attach("later.png");
	await page.keyboard.type("still writing");
	live();
	await page.locator("[data-composer-send]:enabled").waitFor();
	assert.equal(await field(), "still writing");
	assert.equal(await remove("later.png").count(), 1);
	assert.deepEqual(prompts, []);
});

test("a picture attached after it stays for the next message", async () => {
	await attach("sent.png");
	await page.keyboard.type("Hello");
	await page.keyboard.press("Enter");
	await attach("later.png");
	live();
	while (prompts.length === 0) await page.waitForTimeout(50);
	assert.deepEqual([prompts[0]?.text, prompts[0]?.images?.length], ["Hello", 1]);
});

test("a picture taken away since is not sent, nor another in its place", async () => {
	await attach("sent.png");
	await page.keyboard.press("Enter");
	await remove("sent.png").click();
	await attach("later.png");
	live();
	await page.locator("[data-composer-send]:enabled").waitFor();
	assert.equal(await remove("later.png").count(), 1);
	assert.deepEqual(prompts, []);
});
