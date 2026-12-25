// The Steps pane beside a side chat in Chrome with a live session: it opens over the side chat, in its group of tabs,
// and shows the run pressed there; the side chat shown again takes the keys, its draft as it was.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-side-steps-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	const call = { type: "toolCall", id: "b1", name: "bash", arguments: { command: "echo hi" } };
	const replies = [
		{ content: [{ type: "text", text: "Hello." }] },
		{ content: [call], stopReason: "toolUse" },
		{ content: [{ type: "text", text: "Finished." }] },
	];
	writeFileSync(script, JSON.stringify({ replies }));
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
	page.setDefaultTimeout(20_000);
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("a run pressed in the side chat shows its steps, and the side chat shown again takes the keys", async () => {
	await page.locator("textarea, [contenteditable=true]").first().click();
	await page.keyboard.type("Go");
	await page.keyboard.press("Enter");
	await page.getByText("Hello.").waitFor();
	const field = page.locator("[data-side-chat] [data-message]");
	const focused = () => page.waitForFunction(() => document.activeElement?.matches("[data-side-chat] [data-message]"));
	await page.keyboard.press("Alt+/");
	await focused();
	await page.keyboard.type("Run it");
	await page.keyboard.press("Enter");
	await page.getByText("Finished.").waitFor();
	await page.keyboard.type("And");

	await page.locator("[data-side-chat]").getByText("Ran a command").click();
	await page.getByRole("button", { name: /^Ran echo hi/ }).waitFor();
	assert.equal(await field.isVisible(), false, "the Steps pane stands over the side chat");

	await page.locator("[data-pane-tab=side]").click();
	await focused();
	await page.keyboard.type(" then?");
	assert.equal(await field.innerText(), "And then?");
});
