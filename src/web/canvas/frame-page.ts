// The document an `html` canvas runs as in its frame: the agent's HTML after the window's look and a small bridge.
// The frame is sandboxed without `allow-same-origin`, so the page has an origin of its own and reaches none of the
// app: not its cookie, its storage, its server or its document. It runs under the policy of the frame's own page
// (public/canvas-frame.html), which loads nothing from the network. A page can still send the frame itself to
// another address: the app's policy lets the frame load only the app's own, and the pane takes such a page away.
// Forms are allowed to run their `submit` handlers (a sandbox without `allow-forms` never fires them). Pure.

/** The window's look as a canvas takes it: the scheme, and the brand's basic colours and fonts as CSS values. */
export interface Look {
	scheme: "light" | "dark";
	/** The size and line height of the window's text, as `font` writes them: "14px/20px". */
	text: string;
	/** The `--pi-*` properties by name. */
	vars: Record<string, string>;
}

/** The frame's sandbox: scripts, and forms for their `submit` events. No same origin, popups, or top navigation. */
export const FRAME_SANDBOX = "allow-scripts allow-forms";

/** What the frame's page says to the pane, each a message's `piGui`. */
export type FrameMessage = { piGui: "send"; value: unknown } | { piGui: "open"; url: string } | { piGui: "here" };

// Runs before the page's own scripts. `pi.send(value)` posts a JSON value to the pane, which passes it to the agent.
// A press on a link to a web address asks the pane to open it in a tab: the frame itself only ever shows this page.
// The pane posts the look when the frame has loaded and when the window's scheme changes; the answer "here" tells
// it that the frame still shows this page.
const BRIDGE = `(() => {
	const root = document.documentElement;
	const pi = { scheme: LOOK.scheme, send: (value) => parent.postMessage({ piGui: "send", value: JSON.parse(JSON.stringify(value)) }, "*") };
	Object.defineProperty(globalThis, "pi", { value: pi });
	addEventListener("message", (event) => {
		const look = event.source === parent && event.data && event.data.piGui === "look" ? event.data.look : undefined;
		if (!look) return;
		root.style.colorScheme = look.scheme;
		for (const name in look.vars) root.style.setProperty(name, look.vars[name]);
		parent.postMessage({ piGui: "here" }, "*");
		if (pi.scheme === look.scheme) return;
		pi.scheme = look.scheme;
		dispatchEvent(new Event("pi-scheme"));
	});
	addEventListener("click", (event) => {
		const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
		if (!link || !/^https?:/.test(link.href)) return;
		event.preventDefault();
		parent.postMessage({ piGui: "open", url: link.href }, "*");
	});
})();`;

/** `text` inside a `<script>` or `<style>`: nothing in it ends the element. */
function inert(text: string): string {
	return text.replace(/</g, "\\3c ");
}

/** The look as the page's first style sheet: every rule gives way to the page's own. */
function sheet(look: Look): string {
	const vars = Object.entries(look.vars)
		.map(([name, value]) => `${name}:${value}`)
		.join(";");
	return inert(
		`:root{color-scheme:${look.scheme};${vars}}` +
			`html{background:var(--pi-background);color:var(--pi-text);font:${look.text} var(--pi-font)}` +
			"body{margin:16px}a{color:var(--pi-accent)}code,pre,kbd,samp{font-family:var(--pi-font-mono)}" +
			"hr{border:0;border-top:1px solid var(--pi-border)}",
	);
}

/** The frame's document for the agent's `html`. A doctype or `<html>` of the page's own merges into this one's. */
export function framePage(html: string, look: Look): string {
	const data = JSON.stringify(look).replace(/</g, "\\u003c");
	return (
		`<!doctype html><meta charset="utf-8">` +
		`<style>${sheet(look)}</style><script>const LOOK=${data};${BRIDGE}</script>${html}`
	);
}
