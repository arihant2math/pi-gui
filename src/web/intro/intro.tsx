// From Pi Roam (apps/roam/plugins/home/intro.tsx, MIT). What differs: it lands on the Pi lockup ("PI", two letters) on
// the cover it plays over, not on Home's hero, so it never waits for where it lands; it starts as the Mac app uncovers
// the page; and since that page is live under the cover, the key that skips it and Tab are kept from the page, and a
// press skips it as its click, which the cover is still there to take.
//
// The Pi intro (`PiIntro`): what the app starts with, played on a cover over the page (`start-intro.tsx`). pi.dev's
// block logo assembles at the size and place it always had (`intro-blocks.ts`); once the symbol has its colors it
// glides and shrinks onto the lockup's symbol cells (`lockup.tsx`), where the lockup's own symbol takes over, and "PI"
// appears a letter at a time as the lockup's own lettering. Nothing is drawn twice: the intro's last frame is the
// lockup. A tap or a key (not Tab, not a shortcut) skips it. With reduced motion nothing travels: the symbol fades in
// where it lives, then the lettering. It draws on a canvas over the cover on the display's frames, in the page's
// colors (its text, the brand's logo tokens), and hands the lockup over through the view's `data-intro-symbol` and
// `data-intro-letters` (`start-intro.module.css` hides both until then).

import { type RefObject, useEffect, useRef } from "react";
import { uncovered } from "../app/host-bridge.ts";
import styles from "./intro.module.css";
import {
	assembly,
	BOARD_H,
	BOARD_W,
	type Cells,
	cellsAt,
	type Palette,
	paintCells,
	SYMBOL_CELLS,
	SYMBOL_LEFT,
	SYMBOL_TOP,
	stageOf,
} from "./intro-blocks.ts";
import { messages } from "./messages.ts";
import { EASE_OUT, easeInOut, M, reducedMotion } from "./motion.ts";
import { PI_LETTERS } from "./pi-lettering.ts";

/**
 * The intro over `view` (the cover, the lockup inside it); `onDone` once it ended (played, or nothing to play it on;
 * `skipped`: the person cut it short).
 */
export function PiIntro({
	view,
	onDone,
}: {
	readonly view: RefObject<HTMLElement | null>;
	readonly onDone: (skipped: boolean) => void;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const done = useRef(onDone);
	done.current = onDone;
	useEffect(() => {
		const element = canvas.current;
		const ctx = element?.getContext("2d");
		const root = view.current;
		const symbol = root?.querySelector("[data-symbol]");
		if (element === null || ctx === null || ctx === undefined || root === null || symbol == null) {
			done.current(false);
			return;
		}
		const scene: Scene = { root, symbol, canvas: element, ctx };
		const plan = reducedMotion() ? stillPlan(scene) : fullPlan(scene);
		let start: number | undefined;
		let ended = false;
		let frame = 0;
		function tick(now: number) {
			start ??= now;
			if (plan.at(now - start)) frame = requestAnimationFrame(tick);
			else end(false);
		}
		function end(skipped: boolean) {
			if (ended) return;
			stop();
			plan.finish();
			done.current(skipped);
		}
		// Ended, it takes no more keys or presses: they are the page's while the cover leaves.
		const stop = () => {
			ended = true;
			cancelAnimationFrame(frame);
			removeEventListener("keydown", key, true);
			element.removeEventListener("pointerdown", hold);
			element.removeEventListener("click", skip);
		};
		const skip = (event: Event) => {
			event.preventDefault();
			end(true);
		};
		// The press moves no focus out of the page under the cover.
		const hold = (event: Event) => event.preventDefault();
		// Taken on its way down: the page under the cover has the focus, so the key that skips is not typed into it, and
		// Tab moves nothing there.
		const key = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			event.stopPropagation();
			if (event.key === "Tab") event.preventDefault();
			else skip(event);
		};
		addEventListener("keydown", key, true);
		element.addEventListener("pointerdown", hold);
		element.addEventListener("click", skip);
		// Behind the Mac app's own cover nobody would see it start.
		void uncovered.then(() => {
			if (!ended) frame = requestAnimationFrame(tick);
		});
		return () => {
			stop();
			delete root.dataset.introSymbol;
			delete root.dataset.introLetters;
		};
	}, [view]);
	return <canvas aria-label={messages.pi} className={styles.canvas} ref={canvas} role="img" />;
}

/** What the intro plays on: the cover, the lockup's symbol in it, the canvas over the cover and its context. */
type Scene = {
	readonly root: HTMLElement;
	readonly symbol: Element;
	readonly canvas: HTMLCanvasElement;
	readonly ctx: CanvasRenderingContext2D;
};

/** One way to play the intro: `at(t)` draws it `t` ms in and answers whether it goes on; `finish()` ends it whole. */
type Plan = { readonly at: (t: number) => boolean; readonly finish: () => void };

/**
 * The intro in full: the assembly on today's stage, a beat on the colored symbol, its glide onto the lockup's symbol,
 * then the letters, one every `M.introLetter`; it ends a letter's time after the last.
 */
function fullPlan(scene: Scene): Plan {
	const { frames, colored } = assembly();
	const settleAt = colored + M.introBeat;
	const landAt = settleAt + M.introShrink;
	const endAt = landAt + PI_LETTERS.length * M.introLetter;
	const painter = canvasPainter(scene);
	return {
		at(t) {
			if (t < settleAt) {
				painter.board(cellsAt(frames, t));
				return true;
			}
			if (t < landAt) {
				painter.settle(easeInOut((t - settleAt) / M.introShrink));
				return true;
			}
			painter.clear();
			reveal(scene.root, Math.min(PI_LETTERS.length, 1 + Math.floor((t - landAt) / M.introLetter)));
			return t < endAt;
		},
		finish() {
			painter.clear();
			reveal(scene.root, PI_LETTERS.length);
		},
	};
}

/**
 * The intro with reduced motion: the lockup's symbol fades in where it lives, the lettering a moment later, and it
 * ends `M.introStill` after the symbol started; nothing on the canvas.
 */
function stillPlan({ root, symbol }: Scene): Plan {
	let started = false;
	return {
		at(t) {
			if (!started) {
				started = true;
				reveal(root, PI_LETTERS.length);
				const fade = [{ opacity: 0 }, { opacity: 1 }];
				symbol.animate(fade, { duration: M.introFade, easing: EASE_OUT, fill: "backwards" });
				root.querySelector("[data-wordmark]")?.animate(fade, {
					duration: M.introFade,
					delay: M.introFadeGap,
					easing: EASE_OUT,
					fill: "backwards",
				});
			}
			return t < M.introStill;
		},
		finish() {
			reveal(root, PI_LETTERS.length);
		},
	};
}

/** Shows the lockup's symbol and its first `letters` letters (`start-intro.module.css`). */
function reveal(root: HTMLElement, letters: number): void {
	root.dataset.introSymbol = "";
	root.dataset.introLetters = String(letters);
}

/**
 * Paints the intro on the canvas at its size on screen, sharp on any pixel density, in the page's colors: the board on
 * today's stage (repainted only when its cells or the canvas change), the symbol on its way to the lockup, or nothing.
 */
function canvasPainter({ canvas, ctx, symbol }: Scene) {
	let painted: { readonly cells: Cells; readonly width: number; readonly height: number } | undefined;
	// The backing store at the canvas's size in device pixels (resizing it clears it), and the canvas's place.
	const fit = () => {
		const rect = canvas.getBoundingClientRect();
		const ratio = devicePixelRatio || 1;
		const width = Math.max(1, Math.round(rect.width * ratio));
		const height = Math.max(1, Math.round(rect.height * ratio));
		if (canvas.width !== width) canvas.width = width;
		if (canvas.height !== height) canvas.height = height;
		// Device pixels from the canvas's corner, so a cell's edges round where the page rounds its boxes' (from the view's
		// origin, not the canvas's).
		const x = (left: number) => left * ratio - Math.round(rect.left * ratio);
		const y = (top: number) => top * ratio - Math.round(rect.top * ratio);
		return { rect, ratio, x, y };
	};
	const palette = (): Palette => {
		const style = getComputedStyle(canvas);
		const token = (name: string) => style.getPropertyValue(name).trim();
		return {
			ink: style.color,
			blue: token("--semantic-color-logo-symbol-1"),
			coral: token("--semantic-color-logo-symbol-2"),
			yellow: token("--semantic-color-logo-symbol-3"),
		};
	};
	return {
		/** The board's `cells` on today's stage, clipped to the board as today's canvas was. */
		board(cells: Cells) {
			const { rect, ratio, x, y } = fit();
			if (painted?.cells === cells && painted.width === rect.width && painted.height === innerHeight) return;
			painted = { cells, width: rect.width, height: innerHeight };
			const stage = stageOf(rect.width, innerHeight);
			const left = x(rect.left + stage.left);
			const top = y(rect.top + stage.top);
			const cell = stage.cell * ratio;
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			ctx.save();
			ctx.beginPath();
			ctx.rect(Math.round(left), Math.round(top), Math.round(BOARD_W * cell), Math.round(BOARD_H * cell));
			ctx.clip();
			paintCells(ctx, cells, { left, top, cell }, palette());
			ctx.restore();
		},
		/** The colored symbol `k` of the way (eased) from the stage onto the lockup's symbol, shrinking as it goes. */
		settle(k: number) {
			const { rect, ratio, x, y } = fit();
			painted = undefined;
			const stage = stageOf(rect.width, innerHeight);
			const from = {
				left: rect.left + stage.left + SYMBOL_LEFT * stage.cell,
				top: rect.top + stage.top + SYMBOL_TOP * stage.cell,
			};
			const to = symbol.getBoundingClientRect();
			const cell = lerp(stage.cell, to.width / 4, k);
			const left = x(lerp(from.left, to.left, k) - SYMBOL_LEFT * cell);
			const top = y(lerp(from.top, to.top, k) - SYMBOL_TOP * cell);
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			paintCells(ctx, SYMBOL_CELLS, { left, top, cell: cell * ratio }, palette());
		},
		clear() {
			painted = undefined;
			ctx.clearRect(0, 0, canvas.width, canvas.height);
		},
	};
}

function lerp(from: number, to: number, k: number): number {
	return from + (to - from) * k;
}
