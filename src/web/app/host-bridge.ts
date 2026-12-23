// After Pi Roam's host bridge (apps/roam/plugins/host-bridge: handshake.ts, safe-areas.ts, controls.ts), much
// reduced: the same messages, so the frame's CSS is the one Pi Roam's app drives.
//
// The page's side of the host bridge. In the Mac app (mac/) the page fills the window and the window's own buttons
// float over it. The two talk, version 1 JSON messages, the page through WebKit's message handler `piHost`, the app
// as the event `pi-host` on `window`:
//
// - The page says `hello`; the app answers `hello` with its values (the insets and the titlebar area: the title
//   row's span beside the window buttons), which go onto `:root` as `--safe-area-inset-*` and `--titlebar-area-*`.
//   Once they are drawn the page says `ready`, and the app uncovers it. Later `values` follow the window.
// - The page tells its theme (`appearance`) and where it is (`route`), which the app opens at its next launch.
// - WebKit has no CSS `app-region`: the app gives the pointer in the title row (`pointer`), and the page answers
//   with the box of what is under it, or `null` where the window may drag: where `--app-region: drag` is inherited.
// - `navigate` shows a route (a pressed notification's), `command` runs one of the page's commands (a menu item's),
//   the page's `notify` becomes a system notification, and its `open` a web address opened in the person's browser:
//   the app's web view opens no window of its own.
//
// In a browser there is no host: nothing here runs, the properties are absent and every rule falls back.

import { declaredCommands, handlerOf } from "../commands/commands.ts";
import { runCommand } from "../commands/key-dispatch.ts";
import { scopeChain } from "../commands/scope.ts";
import { hrefOf, type Router } from "./router.ts";
import { theme } from "./theme.ts";

const VERSION = 1;

interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Where the app's own controls are, in CSS pixels of the viewport. */
interface Values {
	insets: { top: number; right: number; bottom: number; left: number };
	titlebarArea: Rect;
	/** From the titlebar area's right edge to the viewport's: unlike the area's width, the same at every window size. */
	titlebarAreaInsetRight: number;
	/**
	 * Whether macOS lets the app show a notification: all but the person's refusal, since the first one asks them.
	 * An app built before it said so shows them.
	 */
	notifications?: boolean;
}

type HostMessage = { version: number } & (
	| { kind: "hello" | "values"; sequence: number; values: Values }
	| { kind: "pointer"; ask: number; at: { x: number; y: number } | null }
	| { kind: "navigate"; key: string }
	| { kind: "command"; id: string }
);

/** The app's message handler; absent in a browser. */
const host = (
	globalThis as { webkit?: { messageHandlers?: Record<string, { postMessage(message: unknown): void } | undefined> } }
).webkit?.messageHandlers?.piHost;

/** Whether the page is in the Mac app. */
export const hasHost = host !== undefined;

const cover = Promise.withResolvers<void>();
if (host === undefined) cover.resolve();

/** Settles as the app uncovers the page (the page said `ready`); in a browser nothing covers it. */
export const uncovered = cover.promise;

function send(message: { kind: string; [field: string]: unknown }): void {
	host?.postMessage({ ...message, version: VERSION });
}

/**
 * Shows a system notification through the app the page is in; a press brings its window forward on `session`.
 * One with the `tag` of an earlier one replaces it. Answers false in a browser, which has notifications of its own.
 */
export function hostNotify(title: string, body?: string, session?: string, tag?: string): boolean {
	if (host === undefined) return false;
	const key = session === undefined ? null : hrefOf({ screen: "session", session });
	send({ kind: "notify", title, body: body ?? "", key, tag: tag ?? null });
	return true;
}

/**
 * Opens a web address in the person's browser through the app the page is in. Answers false in a browser, which
 * opens tabs itself, and for an address that is not the web's: the app opens no other.
 */
export function hostOpen(url: string): boolean {
	if (host === undefined || !/^https?:\/\//i.test(url)) return false;
	send({ kind: "open", url });
	return true;
}

let notifications = true;
const notificationFollowers = new Set<() => void>();

/** Whether a notification given to the app shows, as the app said last; read and followed as a stored value is. */
export const hostNotifications = {
	read: () => notifications,
	subscribe: (changed: () => void) => {
		notificationFollowers.add(changed);
		return () => void notificationFollowers.delete(changed);
	},
};

function apply({ insets, titlebarArea, titlebarAreaInsetRight }: Values): void {
	const style = document.documentElement.style;
	for (const side of ["top", "right", "bottom", "left"] as const) {
		style.setProperty(`--safe-area-inset-${side}`, `${insets[side]}px`);
	}
	for (const part of ["x", "y", "height"] as const) {
		style.setProperty(`--titlebar-area-${part}`, `${titlebarArea[part]}px`);
	}
	// The width follows the viewport's by itself: a resize needs no new values, and no restyle of the whole page.
	style.setProperty("--titlebar-area-width", `calc(100vw - ${titlebarArea.x}px - ${titlebarAreaInsetRight}px)`);
}

/** Speaks to the app the page is in, for the page's life; does nothing in a browser. */
export function startHostBridge(router: Router): void {
	if (host === undefined) return;
	/** The highest number the app gave its values. */
	let sequence = 0;
	/** Counts the `hello`s answered: only the latest one's `ready` goes. */
	let settling = 0;
	/** The app's pointer in the title row, and whether the window was last said to drag there. */
	let pointer: { ask: number; x: number; y: number } | undefined;
	let drags: boolean | undefined;
	let looking = 0;

	const hello = () => send({ kind: "hello", appearance: theme.read() });
	const route = () => send({ kind: "route", key: location.pathname + location.search });

	// `ready` goes once the values are on screen: the first frame after them paints them, the second begins after
	// that paint; later while the page has drawn nothing yet. A window nobody sees (behind another) draws no frames,
	// and the app's cover need not wait for it: its turns are moments instead.
	const settle = () => {
		const mine = ++settling;
		let turns = 2;
		const turn = () => {
			if (mine !== settling) return;
			turns--;
			if (turns > 0 || document.getElementById("root")?.firstChild == null) wait();
			else {
				send({ kind: "ready", sequence });
				cover.resolve();
			}
		};
		const wait = () => (document.hidden ? setTimeout(turn, 50) : requestAnimationFrame(turn));
		wait();
	};

	// Answered at once and again whenever what is under a resting pointer changes (a menu opening over the row).
	const look = () => {
		if (pointer === undefined) return;
		const hit = document.elementFromPoint(pointer.x, pointer.y);
		const free = hit !== null && getComputedStyle(hit).getPropertyValue("--app-region").trim() === "drag";
		if (free !== drags) {
			drags = free;
			// The box of what is under the pointer; where nothing is (the document's scrollbar), the point itself.
			const box = hit?.getBoundingClientRect() ?? new DOMRect(pointer.x, pointer.y, 1, 1);
			const control = free ? null : { x: box.x, y: box.y, width: box.width, height: box.height };
			send({ kind: "pointer", ask: pointer.ask, control });
		}
		looking = requestAnimationFrame(look);
	};

	addEventListener("pi-host", (event) => {
		const message = (event as CustomEvent<HostMessage>).detail;
		if (message.version !== VERSION) return;
		switch (message.kind) {
			case "hello":
			case "values":
				if (message.sequence > sequence) {
					sequence = message.sequence;
					apply(message.values);
					notifications = message.values.notifications !== false;
					for (const changed of notificationFollowers) changed();
				}
				if (message.kind === "hello") {
					settle();
					route();
				}
				return;
			case "pointer":
				cancelAnimationFrame(looking);
				pointer = message.at === null ? undefined : { ask: message.ask, ...message.at };
				drags = undefined;
				look();
				return;
			case "navigate":
				router.go(message.key);
				return;
			case "command": {
				const command = declaredCommands().find((each) => each.id === message.id);
				const handler = command && handlerOf(command, scopeChain(document.activeElement));
				if (command && handler) runCommand(command, handler);
			}
		}
	});
	router.subscribe(route);
	theme.subscribe(() => send({ kind: "appearance", preference: theme.read() }));
	// A document brought back by Back or Forward starts over: the app forgot it.
	addEventListener("pageshow", (event) => {
		if (event.persisted) hello();
	});
	hello();
}
