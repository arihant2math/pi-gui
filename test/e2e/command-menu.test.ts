// The command menu in Chrome, on the built page's fixtures. Where a page's rows arrive after it opens, the first row is
// highlighted as if it had been there from the start, so Enter and Tab act on it; Back from a page shows the
// commands the menu opened with; from a phone's rail drawer it is the menu of the screen behind the drawer; and a
// phone's bigger text cuts no command's name. The larger editor it opens leaves the caret at the end of the message.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { type RunningServer, startServer } from "../../src/server/server.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "pi-gui-menu-"));
let server: RunningServer;
let browser: Browser;
let page: Page;

/** Shows the menu's fixture `id` and waits for its first row to be the highlighted one, which the field names. */
async function opens(id: string): Promise<void> {
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent(`command menu/${id}`)}`, server.url).href);
	const first = page.locator("[data-menu-row]").first();
	await first.and(page.locator("[data-highlighted]")).waitFor({ timeout: 10_000 });
	const field = page.locator("[data-command-menu] input[role=combobox]");
	assert.equal(await field.getAttribute("aria-activedescendant"), await first.getAttribute("id"));
}

before(async () => {
	const webDir = join(temp, "web");
	const agentDir = join(temp, "agent");
	mkdirSync(agentDir);
	execFileSync(process.execPath, ["scripts/build-web.ts", "--fixtures"], {
		cwd: root,
		env: { ...process.env, PI_GUI_WEB_DIR: webDir },
	});
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_OFFLINE = "1";
	server = await startServer({ port: 0, webDir, hostEntry: join(root, "src/host/main.ts") });
	browser = await chromium.launch({ channel: "chrome" });
	page = await browser.newPage();
	// The launch address signs the browser in; the fixture pages then load like the app.
	await page.goto(server.url);
});

after(async () => {
	await browser?.close();
	await server?.close();
	rmSync(temp, { recursive: true, force: true });
});

test("Change folder highlights its first folder once they are listed, and Tab goes into it", async () => {
	await opens("change folder");
	await page.keyboard.press("Tab");
	await page.waitForFunction(
		() => document.querySelector<HTMLInputElement>("[data-command-menu] input")?.value !== "",
	);
});

test("a search the session page opens with highlights its first match, and Enter goes to it", async () => {
	await opens("switch session, searched");
	await page.keyboard.press("Enter");
	await page.locator("[data-command-menu]").waitFor({ state: "detached" });
});

test("picking a session closes the drawer a narrow window has for the menu, by a click and by Enter", async () => {
	const size = page.viewportSize();
	await page.setViewportSize({ width: 500, height: 800 });
	try {
		const menu = page.locator("[data-command-menu]");
		await opens("switch session");
		await page.locator("a[data-menu-row]").last().click();
		await menu.waitFor({ state: "detached" });
		await opens("switch session, searched");
		await page.keyboard.press("Enter");
		await menu.waitFor({ state: "detached" });
	} finally {
		if (size !== null) await page.setViewportSize(size);
	}
});

test("Back from a page picked in the menu lists the session's commands again", async () => {
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent("frame/session")}`, server.url).href);
	await page.locator("[data-session] [contenteditable=true]").first().click();
	await page.keyboard.press("ControlOrMeta+k");
	const rows = page.locator("[data-menu-row]");
	const rename = rows.filter({ hasText: "Rename session…" });
	await rename.waitFor();
	const commands = await rows.allInnerTexts();
	await rename.click();
	await page.locator("[data-menu-chip]").click();
	await page.locator("[data-menu-chip]").waitFor({ state: "detached" });
	await rows.first().waitFor();
	assert.deepEqual(await rows.allInnerTexts(), commands);
});

test("on a phone at 200 % text every command's name is whole, and its key caps stay in the row", async () => {
	const phone = await browser.newPage({ viewport: { width: 390, height: 780 } });
	try {
		await phone.goto(server.url);
		await phone.evaluate(() => localStorage.setItem("pi-gui.text-size", "2"));
		await phone.goto(new URL(`/fixtures.html?show=${encodeURIComponent("frame/session")}`, server.url).href);
		await phone.locator("[data-session] [contenteditable=true]").first().click();
		await phone.keyboard.press("ControlOrMeta+k");
		// A key of three caps, wider than half the row.
		await phone.locator("[data-menu-row] kbd:nth-of-type(3)").first().waitFor();
		const cut = await phone.locator("button[data-menu-row]").evaluateAll((rows) =>
			rows
				.filter((row) => {
					const title = row.children[1] as HTMLElement;
					const end = row.getBoundingClientRect().right;
					const caps = [...row.querySelectorAll("kbd")];
					return (
						title.scrollWidth > title.clientWidth || caps.some((cap) => cap.getBoundingClientRect().right > end)
					);
				})
				.map((row) => row.textContent),
		);
		assert.deepEqual(cut, []);
	} finally {
		await phone.close();
	}
});

test("on a phone the drawer's Search closes the drawer and offers the session's commands", async () => {
	const size = page.viewportSize();
	await page.setViewportSize({ width: 390, height: 780 });
	try {
		await page.goto(new URL("/fixtures.html?show=frame/session", server.url).href);
		// The session's own command is there once the session is.
		await page.locator("[data-pane]").first().waitFor();
		const drawer = page.locator("[data-rail-drawer]");
		await page.locator("[data-rail-open]").click();
		await drawer.getByRole("button", { name: /^Search/ }).click();
		await page.locator("[data-menu-row]", { hasText: "Show session tree" }).waitFor({ timeout: 10_000 });
		await drawer.waitFor({ state: "hidden" });
		// The drawer gone, the field still has the focus; the menu gone, ☰ has it.
		const field = page.locator("[data-command-menu] input[role=combobox]");
		assert.ok(await field.evaluate((element) => element === document.activeElement));
		await page.keyboard.press("Escape");
		await page.locator("[data-command-menu]").waitFor({ state: "detached" });
		await page.waitForFunction(() => document.activeElement?.matches("[data-rail-open]"));
	} finally {
		if (size !== null) await page.setViewportSize(size);
	}
});

test("after Done in the larger editor, writing goes on at the end of the message", async () => {
	await page.goto(new URL(`/fixtures.html?show=${encodeURIComponent("frame/session")}`, server.url).href);
	const field = page.locator("[data-session] [contenteditable=true]").first();
	await field.click();
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.type("a draft");
	/** Adds `more` in the larger editor, then waits for the composer to have the focus again. */
	const edit = async (more: string) => {
		await page.keyboard.press("ControlOrMeta+k");
		await page.locator("[data-menu-row]").filter({ hasText: "Edit message in a larger editor…" }).click();
		const sheet = page.locator("[data-draft-editor] textarea:focus");
		await sheet.waitFor();
		await page.keyboard.type(more);
		await page.keyboard.press("ControlOrMeta+Enter");
		await sheet.waitFor({ state: "detached" });
		await field.and(page.locator(":focus")).waitFor();
		// The caret is placed in the next frame.
		await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
	};
	await edit(" and more");
	await page.keyboard.type("!");
	assert.equal(await field.innerText(), "a draft and more!");
	// Also where nothing was changed.
	await page.keyboard.press("Home");
	await edit("");
	await page.keyboard.type("!");
	assert.equal(await field.innerText(), "a draft and more!!");
});
