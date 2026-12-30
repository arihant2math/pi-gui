// A terminal draws at a session's address in Chrome, with a live session and a real shell, on the page as it ships: built
// without the fixtures, whose build splits the scripts otherwise and so may name the files beside them otherwise.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-terminal-load-"));
let server: RunningServer;
let browser: Browser;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	writeFileSync(script, JSON.stringify({ replies: [{ content: [{ type: "text", text: "Hello." }] }] }));
	execFileSync(process.execPath, ["scripts/build-web.ts"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_GUI_FAUX = script;
	process.env.PI_OFFLINE = "1";
	process.env.SHELL = "/bin/sh";
	server = await startServer({ port: 0, webDir, hostEntry: join(root, "src/host/main.ts") });
	browser = await chromium.launch({ channel: "chrome" });
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("a terminal opened in a session loads its WebAssembly and draws the shell", async () => {
	const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
	await page.addInitScript(() => sessionStorage.setItem("pi-gui.intro", "played"));
	await page.goto(server.url);
	await page.locator("textarea, [contenteditable=true]").first().click();
	await page.keyboard.type("Hello");
	await page.keyboard.press("Enter");
	await page.waitForURL(/\/s\//);
	await page.locator("[data-pane-add]").first().click();
	await page.locator("[data-pane-add-item^=terminal]").first().click();
	const asked = page.waitForResponse(/\.wasm$/);
	await page.locator("[data-terminals-new]").click();
	assert.match(new URL((await asked).url()).pathname, /^\/assets\//);
	await page.locator("[data-terminal-screen]", { hasText: "$" }).waitFor();
});
