// The Changes pane in Chrome with a live session in a git repository: the uncommitted change shows as a diff, a
// comment on lines of it is a draft that outlasts a reload, and Send hands it to the agent as the person's message,
// which the transcript shows and the agent answers.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = realpathSync(mkdtempSync(join(tmpdir(), "pi-gui-changes-")));
let server: RunningServer;
let browser: Browser;
let page: Page;

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	const repository = join(temp, "webshop");
	const script = join(temp, "script.json");
	for (const dir of [agentDir, repository]) mkdirSync(dir);
	const git = (...args: string[]) =>
		execFileSync("git", ["-c", "user.name=Ann", "-c", "user.email=ann@example.com", ...args], { cwd: repository });
	git("init", "--quiet", "--initial-branch=main");
	writeFileSync(join(repository, "sum.ts"), "let total = 0;\nfor (const value of values) total += value;\n");
	git("add", ".");
	git("commit", "--quiet", "-m", "Start");
	writeFileSync(join(repository, "sum.ts"), "let total = 0;\nfor (const value of values) {\n\ttotal += value;\n}\n");

	const says = (text: string) => ({ content: [{ type: "text", text }] });
	writeFileSync(script, JSON.stringify({ replies: [says("Hello."), says("One line again.")] }));
	execFileSync(process.execPath, ["scripts/build-web.ts"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_GUI_FAUX = script;
	process.env.PI_OFFLINE = "1";
	server = await startServer({
		port: 0,
		webDir,
		hostEntry: join(root, "src/host/main.ts"),
		launchFolder: repository,
	});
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

test("a comment on a diff's lines is a draft until it is sent to the agent as the person's message", async () => {
	await page.locator("[contenteditable=true]").click();
	await page.keyboard.type("Hi");
	await page.keyboard.press("Enter");
	await page.getByText("Hello.").waitFor();

	await page.locator("[data-pane-add]").click();
	await page.locator('[data-pane-add-item="changes"]').click();
	const file = page.locator('[data-changes-file="sum.ts"]');
	await file.locator('[data-changes-line="new:2"]').click();
	await file.locator('[data-changes-line="new:4"]').click({ modifiers: ["Shift"] });
	// The keyboard stayed with the comment while its lines grew.
	await page.keyboard.type("Why the braces?");
	await file.locator("[data-changes-comment-save]").click();
	const draft = file.locator("[data-changes-comment]");
	assert.match((await draft.textContent()) ?? "", /lines 2–4.*Why the braces\?/);

	await page.reload();
	await draft.waitFor();
	await page.locator('[data-changes-send="1"]').click();
	const sent = page.locator('[data-transcript-review="1"]');
	await sent.waitFor();
	assert.match(
		(await sent.textContent()) ?? "",
		/sum\.ts · lines 2–4.*for \(const value of values\) \{.*Why the braces\?/s,
	);
	await page.getByText("One line again.").waitFor();
	assert.equal(await draft.count(), 0, "a sent comment is the transcript's");
	assert.equal(await page.locator("[data-changes-send]").count(), 0);
});
