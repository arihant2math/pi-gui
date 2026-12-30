// From Pi Roam (apps/roam/plugins/home/motion.ts, MIT): the intro's timings and curves, and Home's exit, which the
// intro's cover leaves with; the rest of Home's motion is not here.
//
// Home's motion, one place for every timing and curve of the first run and the return (the B18 design's `M`): rare
// first-run moments move calmly (400-950 ms, an ease-out with a small blur on arrival); what a person repeats (hover,
// press) stays fast (100-250 ms). With reduced motion nothing travels, scales or blurs: arrivals and exits
// are 160 ms fades and sizes snap. The helpers animate through the Web Animations API, so a caller awaits the end.

import { useSyncExternalStore } from "react";
import { reduceMotion } from "../app/appearance.ts";

/** Arrivals: fast out, a long settle. */
export const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

/** Exits: a soft start, then away. */
const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";

/**
 * `EASE_IN_OUT` (in-place changes and travel: soft at both ends, `cubic-bezier(0.65, 0, 0.35, 1)`) as a function of
 * progress (0 to 1), for motion drawn frame by frame (the intro's canvas): the same cubic Bézier, solved by bisection.
 */
export function easeInOut(x: number): number {
	return cubicBezier(0.65, 0, 0.35, 1, x);
}

/** A CSS `cubic-bezier(x1, y1, x2, y2)` at progress `x`. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
	if (x <= 0) return 0;
	if (x >= 1) return 1;
	const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
	let low = 0;
	let high = 1;
	for (let i = 0; i < 30; i++) {
		const mid = (low + high) / 2;
		if (at(x1, x2, mid) < x) low = mid;
		else high = mid;
	}
	return at(y1, y2, (low + high) / 2);
}

/** Every timing, in milliseconds. */
export const M = {
	introBeat: 120,
	introShrink: 750,
	introLetter: 130,
	introFade: 300,
	introFadeGap: 150,
	introStill: 600,
	homeOut: 250,
	fade: 160,
} as const;

const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * Whether the person asked for reduced motion, of the device or of the page (read when a motion starts, so a change
 * applies to the next one).
 */
export function reducedMotion(): boolean {
	return reduceMotion.read() || matchMedia(REDUCED).matches;
}

/** The same, followed as it changes: for a motion that goes on for long, such as text written in as it arrives. */
export function useReducedMotion(): boolean {
	return useSyncExternalStore(subscribeReduced, reducedMotion);
}

/** Calls `changed` when `reducedMotion` may answer otherwise; one function, so React subscribes once. */
function subscribeReduced(changed: () => void): () => void {
	const query = matchMedia(REDUCED);
	query.addEventListener("change", changed);
	const unfollow = reduceMotion.subscribe(changed);
	return () => {
		query.removeEventListener("change", changed);
		unfollow();
	};
}

/**
 * An exit's plain fade, for an element as tall as the area it covers: it stays out, even once finished. Resolves when
 * it is out (or when it was cancelled: a part unmounted under it), never a rejection.
 */
export function fadeOut(element: Element, duration: number): Promise<void> {
	const animation = element.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: EASE_IN, fill: "forwards" });
	return animation.finished.then(
		() => undefined,
		() => undefined,
	);
}
