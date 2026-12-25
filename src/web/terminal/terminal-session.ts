// One terminal shown on the page: a feed's bytes parsed by a libghostty-vt terminal and drawn into DOM rows. After Pi
// Roam's apps/roam/plugins/terminals/terminal-session.ts, whose attach socket, shared size and server-side terminal
// are a `TerminalFeed` here: the page's terminal is the only emulator, so it is the one that answers the program's
// questions (its cursor's place, its colours), and it always takes the size of its box and tells the feed. The program
// has one size, the last one told, so with a terminal on several pages the one the person types in says its own again.
// What the feed wrote before the page came is drawn first; the program asked its questions of whoever watched then,
// so they are not answered again. A terminal that only shows (`readOnly`) sends the program nothing at all.

import type { Colors, Ghostty, VtTerminal } from "./ghostty.ts";
import { loadGhostty } from "./ghostty-module.ts";
import { KeyboardInput } from "./keyboard-input.ts";
import { type Applied, OutputPump } from "./output-pump.ts";
import { PointerInput } from "./pointer-input.ts";
import { Screen } from "./screen.ts";
import { SelectionHold } from "./selection-hold.ts";
import type { TerminalFeed } from "./terminal.tsx";
import { type TerminalPalette, terminalPalette } from "./terminal-palette.ts";
import { pageColorsOf, watchTheme } from "./terminal-theme.ts";

/** A terminal's size in cells. */
type Cells = { readonly cols: number; readonly rows: number };

/** What a terminal view hands its session: the feed, its elements, and where a failure shows. */
export type TerminalSessionOptions = {
	readonly feed: TerminalFeed;
	/** The screen with the field: it takes the pointer. */
	readonly area: HTMLElement;
	/** Where the rows are drawn, in the terminal's font. */
	readonly content: HTMLElement;
	/** The field that takes the keys, and whether a command takes one pressed in it; none: the terminal only shows. */
	readonly typing:
		| { readonly field: HTMLTextAreaElement; readonly takes: (event: KeyboardEvent) => boolean }
		| undefined;
	/** The terminal can't be shown: libghostty-vt didn't load, or the feed didn't answer what was written so far. */
	readonly onFailed: (error: unknown) => void;
};

/** Lines of scrollback the page's terminal keeps. */
const SCROLLBACK = 10_000;

/** The size of a terminal whose box isn't known yet (its pane is hidden). */
const UNSEEN: Cells = { cols: 80, rows: 24 };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** One terminal on the page, from `start` until `stop`. */
export class TerminalSession {
	readonly #options: TerminalSessionOptions;
	readonly #screen: Screen;
	readonly #pump: OutputPump;
	readonly #keyboard: KeyboardInput | undefined;
	readonly #pointer: PointerInput;
	readonly #hold: SelectionHold;
	readonly #resize: ResizeObserver;
	readonly #stops: (() => void)[] = [];
	#ghostty: Ghostty | undefined;
	/** The terminal's colours over the page's where it is drawn. */
	#palette: TerminalPalette;
	#vt: VtTerminal | undefined;
	/** What the feed wrote before the page came is in the terminal: from then on it is live (keys go, answers too). */
	#caughtUp = false;
	#frame = 0;
	/** The next draw draws every row (after a resize, a release, new colours, a time unseen). */
	#full = false;
	/** The cells the box holds, as last measured; none while it isn't shown (its pane hidden, a tab behind another). */
	#box: Cells | undefined;
	/** The size this page last told the feed; another page may have told it one since. */
	#told: Cells | undefined;
	#stopped = false;

	constructor(options: TerminalSessionOptions) {
		this.#options = options;
		this.#palette = terminalPalette(pageColorsOf(options.content));
		this.#screen = new Screen(options.content);
		this.#hold = new SelectionHold(this.#screen.rows, () => this.#schedule(true));
		this.#pump = new OutputPump({
			ready: () => this.#ghostty !== undefined,
			apply: (applied) => this.#apply(applied),
			parsed: () => this.#draw(),
		});
		const { typing } = options;
		this.#keyboard =
			typing === undefined
				? undefined
				: new KeyboardInput(typing.field, {
						encodeKey: (input) => this.#vt?.encodeKey(input),
						encodePaste: (text) => this.#vt?.encodePaste(text),
						send: (bytes) => this.#send(bytes),
						takes: typing.takes,
					});
		this.#pointer = new PointerInput(options.area, {
			vt: () => this.#vt,
			screen: this.#screen,
			content: options.content,
			input:
				typing === undefined
					? { kind: "watch" }
					: {
							kind: "act",
							field: typing.field,
							report: (bytes) => this.#write(bytes),
							arrow: (code) => this.#keyboard?.key({ code, key: code }),
						},
			selected: () => this.#hold.selection() !== undefined,
			scrolled: () => {
				this.#hold.release();
				this.#schedule(false);
			},
		});
		this.#resize = new ResizeObserver(() => this.#boxChanged());
	}

	/** Asks the feed for what was written so far, loads libghostty-vt and starts following the box, the look and the selection. */
	start(): void {
		const { content, area, feed, typing } = this.#options;
		this.#measure();
		this.#resize.observe(content);
		// The cell's size changes without the box's: a font that loaded, the page's text size.
		this.#resize.observe(this.#screen.probe);
		this.#paint();
		this.#stops.push(
			watchTheme(() => {
				this.#palette = terminalPalette(pageColorsOf(content));
				this.#paint();
			}),
		);
		const selection = () => {
			this.#keyboard?.caretMoved();
			this.#hold.changed();
		};
		const copy = (event: ClipboardEvent) => this.#hold.copy(event);
		const focus = () => this.#takeSize();
		document.addEventListener("selectionchange", selection);
		area.addEventListener("copy", copy);
		typing?.field.addEventListener("focus", focus);
		this.#stops.push(() => {
			typing?.field.removeEventListener("focus", focus);
			document.removeEventListener("selectionchange", selection);
			area.removeEventListener("copy", copy);
		});
		const failed = (error: unknown) => {
			if (!this.#stopped) this.#options.onFailed(error);
		};
		loadGhostty().then((ghostty) => {
			if (this.#stopped) return;
			this.#ghostty = ghostty;
			this.#pump.resume();
		}, failed);
		// Followed the moment the answer is in: on one ordered channel, nothing is lost or drawn twice in between.
		feed.replay().then((written) => {
			if (this.#stopped) return;
			this.#pump.push({ kind: "bytes", bytes: encoder.encode(written) });
			this.#pump.push({ kind: "caughtUp" });
			this.#stops.push(feed.subscribe((data) => this.#pump.push({ kind: "bytes", bytes: encoder.encode(data) })));
		}, failed);
	}

	/** Stops following the feed and lets go of everything it holds. */
	stop(): void {
		this.#stopped = true;
		this.#pump.stop();
		this.#keyboard?.stop();
		this.#pointer.stop();
		this.#hold.stop();
		this.#resize.disconnect();
		for (const stop of this.#stops) stop();
		cancelAnimationFrame(this.#frame);
		this.#vt?.free();
		this.#vt = undefined;
	}

	/** Whether the field is under a finger for the browser's Paste menu (a tap then doesn't refocus it). */
	get menu(): boolean {
		return this.#pointer.menu;
	}

	/** A key pressed around the field, which has the focus now. */
	press(event: KeyboardEvent): void {
		this.#keyboard?.press(event);
	}

	/** Pasted text. */
	paste(text: string): void {
		this.#keyboard?.paste(text);
	}

	/** Puts one step of the feed's output into the page's terminal, made at the first one. */
	#apply(applied: Applied): void {
		const vt = this.#vt ?? this.#make(this.#ghostty!);
		switch (applied.kind) {
			case "bytes":
				vt.write(applied.bytes);
				return;
			case "caughtUp":
				this.#caughtUp = true;
				this.#full = true;
				return;
		}
	}

	/** The page's terminal, at its box's size where that is known. */
	#make(ghostty: Ghostty): VtTerminal {
		const vt = ghostty.terminal({
			...(this.#box ?? UNSEEN),
			scrollback: SCROLLBACK,
			colors: colorsOf(this.#palette),
			onReply: (bytes) => {
				if (this.#caughtUp) this.#write(bytes);
			},
			colorScheme: () => this.#palette.scheme,
		});
		this.#vt = vt;
		this.#fit();
		return vt;
	}

	/** Gives the terminal its box's size and tells the feed, where the box is known and isn't the size last told. */
	#fit(): void {
		const vt = this.#vt;
		const box = this.#box;
		if (vt === undefined || box === undefined) return;
		if (this.#told?.cols === box.cols && this.#told.rows === box.rows) return;
		this.#told = box;
		if (vt.cols !== box.cols || vt.rows !== box.rows) {
			const { cell } = this.#screen;
			vt.resize(box.cols, box.rows, cell.width, cell.height);
			this.#schedule(true);
		}
		this.#options.feed.resize(box.cols, box.rows);
	}

	/** Tells the feed this page's size again: the person is at this terminal, and another page may have told its own. */
	#takeSize(): void {
		this.#told = undefined;
		this.#fit();
	}

	/** Measures the cell and the box; whether the cell's size changed. */
	#measure(): boolean {
		const { content } = this.#options;
		const before = this.#screen.cell;
		this.#screen.measure();
		this.#box = content.clientWidth === 0 || content.clientHeight === 0 ? undefined : this.#screen.size();
		const { cell } = this.#screen;
		return cell.width !== before.width || cell.height !== before.height;
	}

	/**
	 * The box or the font changed, or the terminal came back into view: it takes the box's size, and what it missed
	 * drawing while unseen is drawn.
	 */
	#boxChanged(): void {
		if (this.#stopped) return;
		const unseen = this.#box === undefined;
		const resized = this.#measure();
		if (this.#box === undefined) return;
		if (unseen || resized) this.#schedule(true);
		this.#fit();
	}

	/**
	 * Paints the terminal in its palette: its own colours (the ANSI ones a program names, its default text and
	 * background, the cursor), and the screen's CSS ones for the cells in the default colours and for a selection.
	 */
	#paint(): void {
		const style = this.#options.area.style;
		style.setProperty("--term-fg", hex(this.#palette.foreground));
		style.setProperty("--term-bg", hex(this.#palette.background));
		style.setProperty("--term-selection", hex(this.#palette.selection));
		this.#vt?.setColors(colorsOf(this.#palette));
		this.#schedule(true);
	}

	/**
	 * Sends what the person typed, to a program of this page's size: the screen goes back to the bottom, as a
	 * terminal's does, and a fling stops.
	 */
	#send(bytes: Uint8Array): void {
		if (!this.#caughtUp) return;
		this.#pointer.stopFling();
		this.#hold.release();
		this.#vt?.scroll("bottom");
		this.#schedule(false);
		this.#takeSize();
		this.#write(bytes);
	}

	/** Sends `bytes` to the program, for a terminal that types. */
	#write(bytes: Uint8Array): void {
		if (this.#options.typing !== undefined && this.#caughtUp) this.#options.feed.write(decoder.decode(bytes));
	}

	#schedule(all: boolean): void {
		if (all) this.#full = true;
		if (this.#frame !== 0) return;
		this.#frame = requestAnimationFrame(() => {
			this.#frame = 0;
			this.#draw();
		});
	}

	/** Draws what changed (everything after `#full`); nothing while unseen, or while a selection holds the rows. */
	#draw(): void {
		const vt = this.#vt;
		// What was written before the page came is no screen to show half parsed, and rows nobody sees need no drawing.
		// libghostty keeps the changes until the next frame, so a release draws everything that arrived meanwhile.
		if (vt === undefined || !this.#caughtUp || this.#box === undefined || this.#hold.held) return;
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		const all = this.#full;
		this.#full = false;
		const field = this.#options.typing?.field;
		this.#screen.draw(vt.frame(all), vt, (left, top) => {
			// An input method's popup appears where the text goes.
			if (field !== undefined && !this.#pointer.menu) field.style.transform = `translate(${left}px, ${top}px)`;
		});
	}
}

/** `palette` as libghostty's terminal colours. */
function colorsOf(palette: TerminalPalette): Colors {
	return {
		foreground: palette.foreground,
		background: palette.background,
		cursor: palette.cursor,
		palette: palette.ansi,
	};
}

/** 0xRRGGBB as CSS. */
function hex(color: number): string {
	return `#${color.toString(16).padStart(6, "0")}`;
}
