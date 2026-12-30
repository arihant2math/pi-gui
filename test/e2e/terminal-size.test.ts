// One terminal on two pages, in Chrome with a live session and a real shell: the shell has one size, that of the page
// the person types in, also where another page took it since and this one's own size never changed.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-terminal-size-"));
let server: RunningServer;
let browser: Browser;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	writeFileSync(script, JSON.stringify({ replies: [{ content: [{ type: "text", text: "Hello." }] }] }));
	// With the fixtures: a page built without them asks for the terminal's WebAssembly at a wrong address in a session.
	execFileSync(process.execPath, ["scripts/build-web.ts", "--fixtures"], {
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

/** A window `width` wide, signed in, with the panes of `like` when given (a browser keeps them for itself). */
async function windowOf(width: number, like?: Page): Promise<Page> {
	const storageState = await like?.context().storageState();
	const page = await browser.newPage({ viewport: { width, height: 800 }, storageState });
	await page.addInitScript(() => sessionStorage.setItem("pi-gui.intro", "played"));
	await page.goto(server.url);
	return page;
}

/** The shell's width, asked by typing into `page`'s terminal; `mark` tells this answer from the others. */
async function typedWidth(page: Page, mark: string): Promise<number> {
	await page.keyboard.type(`echo ${mark}=$(stty size)=\n`);
	const answer = new RegExp(`${mark}=\\d+ (\\d+)=`);
	const screen = page.locator("[data-terminal-screen]", { hasText: answer });
	await screen.waitFor();
	return Number(answer.exec((await screen.textContent())!)![1]);
}

test("the shell takes the size of the page typed in, after another page took it", async () => {
	const wide = await windowOf(1500);
	await wide.locator("textarea, [contenteditable=true]").first().click();
	await wide.keyboard.type("Hello");
	await wide.keyboard.press("Enter");
	await wide.waitForURL(/\/s\//);
	await wide.locator("[data-pane-add]").first().click();
	await wide.locator("[data-pane-add-item^=terminal]").first().click();
	await wide.locator("[data-terminals-new]").click();
	await wide.locator("[data-terminal-input]:focus").waitFor({ state: "attached" });
	// Keys count once the shell's prompt is drawn.
	await wide.locator("[data-terminal-screen]", { hasText: "$" }).waitFor();
	const width = await typedWidth(wide, "first");

	const phone = await windowOf(390, wide);
	await phone.goto(wide.url());
	await phone.getByText("Terminals", { exact: true }).first().click();
	await phone.locator("[data-terminal-screen]", { hasText: "first=" }).click();
	assert.ok((await typedWidth(phone, "phone")) < width, "the phone's terminal is narrower");

	// The wide window's terminal had the focus all along: its keys alone take the shell back.
	assert.equal(await typedWidth(wide, "back"), width);
});
