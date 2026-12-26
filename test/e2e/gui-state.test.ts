// What gui_state reads of the window, in Chrome with a live session: the session's panes, which are in sight and which
// has the keys, and the text selected in a canvas, which stays while the person writes their message and goes with a
// press in the canvas.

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
const temp = mkdtempSync(join(tmpdir(), "pi-gui-state-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

const GUI =
	'const gui = (name, args) => tools["mcp__pi_gui__" + name](args).then((result) => result.structuredContent);';
const PLAN = `${GUI}
await gui("canvas_show", { id: "plan", title: "Plan", kind: "markdown", content: "Ship on Friday.\\n\\nThen rest." });`;
/** A script that reads the window and shows what it read in a canvas, for the test to read. */
const read = (round: number) => `${GUI}
const state = await gui("gui_state", {});
await gui("canvas_show", { id: "state", title: "State", kind: "code", content: JSON.stringify({ round: ${round}, state }) });`;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const script = join(temp, "script.json");
	mkdirSync(agentDir);
	const runs = (code: string, id: string) => ({
		content: [{ type: "toolCall", id, name: "codemode", arguments: { code } }],
		stopReason: "toolUse",
	});
	const says = (text: string) => ({ content: [{ type: "text", text }] });
	const replies = [runs(PLAN, "c1"), says("Shown."), runs(read(1), "c2"), says("Read once."), runs(read(2), "c3")];
	writeFileSync(script, JSON.stringify({ replies: [...replies, says("Read twice.")] }));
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

/** Sends `text` as the person's message and waits for the answer `answer`. */
async function send(text: string, answer: string): Promise<void> {
	await page.locator("[contenteditable=true]").click();
	await page.keyboard.type(text);
	await page.keyboard.press("Enter");
	await page.getByText(answer).waitFor();
}

/** The windows the script of `round` read. */
async function windows(round: number): Promise<unknown> {
	const shown = page.locator("[data-canvas-code]").filter({ hasText: `"round":${round}` });
	await shown.waitFor();
	return JSON.parse((await shown.textContent()) ?? "").state.windows;
}

test("gui_state reads the panes, the one with the keys, and what is selected in a canvas", async () => {
	await send("Show me the plan.", "Shown.");
	const plan = page.locator("[data-canvas-document]");
	await plan.getByText("Ship on Friday.").selectText();
	// Writing the message takes the page's selection to the message field: the canvas's is still what "this" means.
	await send("Tighten this.", "Read once.");
	const conversation = { pane: "conversation", visible: true, focused: true };
	assert.deepEqual(await windows(1), [
		{
			visible: true,
			focused: true,
			panes: [
				conversation,
				{ pane: "canvas", target: "plan", visible: true, focused: false, selection: "Ship on Friday." },
			],
		},
	]);

	// The canvas the script showed is the tab in use now, the plan behind it; a press in the plan ends its selection.
	await page.locator('[data-pane-tab="canvas:plan"]').click();
	await plan.getByText("Then rest.").click();
	await send("And now?", "Read twice.");
	assert.deepEqual(await windows(2), [
		{
			visible: true,
			focused: true,
			panes: [
				conversation,
				{ pane: "canvas", target: "plan", visible: true, focused: false },
				{ pane: "canvas", target: "state", visible: false, focused: false },
			],
		},
	]);
});
