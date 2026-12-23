// Takes a screenshot of a page with the installed Chrome, for looking at the UI while building it.
// Usage: node test/e2e/shot.ts <url> <out.png> [--width 1280] [--height 800] [--dark] [--wait <ms>] [--then <path>]
//        [--click <selector>]... [--type <text>] [--press <key>]...

import { parseArgs } from "node:util";
import { chromium } from "playwright-core";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		width: { type: "string", default: "1280" },
		height: { type: "string", default: "800" },
		dark: { type: "boolean", default: false },
		wait: { type: "string", default: "500" },
		// biome-ignore lint/suspicious/noThenProperty: the name of a command-line flag
		then: { type: "string" },
		click: { type: "string", multiple: true, default: [] },
		type: { type: "string" },
		press: { type: "string", multiple: true, default: [] },
	},
});
const [url, out] = positionals;
if (!url || !out) throw new Error("usage: shot.ts <url> <out.png>");

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
	viewport: { width: Number(values.width), height: Number(values.height) },
	colorScheme: values.dark ? "dark" : "light",
	deviceScaleFactor: 2,
});
page.on("console", (message) => {
	if (message.type() === "error") console.error(`console: ${message.text()}`);
});
page.on("pageerror", (error) => console.error(`page error: ${error.message}`));
await page.goto(url, { waitUntil: "networkidle" });
if (values.then) await page.goto(new URL(values.then, url).href, { waitUntil: "networkidle" });
for (const selector of values.click) await page.click(selector);
if (values.type) await page.keyboard.type(values.type);
for (const key of values.press) {
	await page.keyboard.press(key);
	await page.waitForTimeout(300);
}
await page.waitForTimeout(Number(values.wait));
await page.screenshot({ path: out });
await browser.close();
