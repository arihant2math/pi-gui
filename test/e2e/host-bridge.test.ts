// The page's side of the host bridge (src/web/app/host-bridge.ts), in Chrome with a stand-in for the Mac app: an
// object where WebKit puts the app's message handler, which keeps what the page says, and the app's messages
// dispatched as the app dispatches them.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

type Message = { kind: string; [field: string]: unknown };

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-bridge-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

/** What a window of 1100 px gives: the buttons at the left of a 52 px row, the area as far after them as they stand
 * from the edge. */
const values = {
	insets: { top: 52, right: 0, bottom: 0, left: 0 },
	titlebarArea: { x: 98, y: 0, width: 1002, height: 52 },
	titlebarAreaInsetRight: 0,
	regions: [{ id: "window-controls", x: 18, y: 18, width: 62, height: 16 }],
};

/** Everything the page said to the app so far. */
function said(): Promise<Message[]> {
	return page.evaluate(() => (window as unknown as { said: Message[] }).said);
}

/** The first message of `kind` the page said that `match` accepts, waited for. */
async function hears(kind: string, match: (message: Message) => boolean = () => true): Promise<Message> {
	for (let tries = 0; tries < 100; tries++) {
		const found = (await said()).find((message) => message.kind === kind && match(message));
		if (found) return found;
		await page.waitForTimeout(20);
	}
	throw new Error(`The page never said ${kind}.`);
}

/** The app says `message`. */
function says(message: Message): Promise<void> {
	return page.evaluate(
		(detail) => void window.dispatchEvent(new CustomEvent("pi-host", { detail: { ...detail, version: 1 } })),
		message,
	);
}

function property(name: string): Promise<string> {
	return page.evaluate((property) => document.documentElement.style.getPropertyValue(property), name);
}

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	mkdirSync(agentDir);
	execFileSync(process.execPath, ["scripts/build-web.ts"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_OFFLINE = "1";
	server = await startServer({ port: 0, webDir, hostEntry: join(root, "src/host/main.ts") });
	browser = await chromium.launch({ channel: "chrome" });
	page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
	await page.addInitScript(() => {
		// These are tests of the page: the intro that covers it as a window starts counts as played.
		sessionStorage.setItem("pi-gui.intro", "played");
		const said: unknown[] = [];
		const piHost = { postMessage: (message: unknown) => said.push(message) };
		Object.assign(window, { said, webkit: { messageHandlers: { piHost } } });
	});
	await page.goto(server.url, { waitUntil: "networkidle" });
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("the page lays itself out by the app's values and says ready once they are drawn", async () => {
	assert.deepEqual(await hears("hello"), { kind: "hello", appearance: "system", version: 1 });
	assert.equal(await property("--titlebar-area-height"), "");
	assert.equal(
		(await said()).some((message) => message.kind === "ready"),
		false,
	);

	await says({ kind: "hello", sequence: 1, values, capabilities: ["pointer", "route"] });
	assert.deepEqual(await hears("ready"), { kind: "ready", sequence: 1, version: 1 });
	assert.deepEqual(await hears("route"), { kind: "route", key: "/", version: 1 });
	assert.equal(await property("--titlebar-area-x"), "98px");
	assert.equal(await property("--titlebar-area-width"), "calc(100vw - 98px - 0px)");
	assert.equal(await property("--safe-area-inset-top"), "52px");
	const top = await page.getByRole("link", { name: "New", exact: true }).boundingBox();
	assert.ok(top !== null && top.y >= 52, "the rail's first item is below the window buttons' row");

	// Later values apply when they are newer, and are not answered.
	const none = { ...values, titlebarArea: { x: 0, y: 0, width: 1100, height: 0 } };
	await says({ kind: "values", sequence: 3, values: none });
	assert.equal(await property("--titlebar-area-height"), "0px");
	await says({ kind: "values", sequence: 2, values });
	assert.equal(await property("--titlebar-area-height"), "0px");
	await says({ kind: "values", sequence: 4, values });
	assert.equal(await property("--titlebar-area-height"), "52px");
	assert.equal((await said()).filter((message) => message.kind === "ready").length, 1);
});

test("the window drags from the empty title row and not from what stands in or over it", async () => {
	await says({ kind: "pointer", ask: 1, at: { x: 200, y: 20 } });
	assert.equal((await hears("pointer", (message) => message.ask === 1)).control, null);
	const item = await page.getByRole("link", { name: "New", exact: true }).boundingBox();
	await says({ kind: "pointer", ask: 2, at: { x: item!.x + 20, y: item!.y + 10 } });
	assert.notEqual((await hears("pointer", (message) => message.ask === 2)).control, null);

	// What opens over a resting pointer is told without a new question.
	await says({ kind: "pointer", ask: 3, at: { x: 550, y: 40 } });
	assert.equal((await hears("pointer", (message) => message.ask === 3)).control, null);
	await says({ kind: "command", id: "open-command-menu" });
	await hears("pointer", (message) => message.ask === 3 && message.control !== null);
	await page.keyboard.press("Escape");
	await says({ kind: "pointer", ask: 4, at: null });
});

test("the app's commands and routes reach the page, and the page tells where it is", async () => {
	await says({ kind: "command", id: "open-settings" });
	await hears("route", (message) => String(message.key).includes("settings"));
	await says({ kind: "navigate", key: "/", entry: "push" });
	await page.waitForFunction(() => location.pathname === "/" && location.search === "");
	await says({ kind: "command", id: "text-bigger" });
	await page.waitForFunction(() => document.documentElement.style.fontSize === "110%");
	await says({ kind: "command", id: "text-reset" });
	await page.waitForFunction(() => document.documentElement.style.fontSize === "");
});
