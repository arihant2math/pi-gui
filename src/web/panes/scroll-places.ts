// Where a pane's scrollers stand, kept over the pane's element moving to another body. The browser forgets a scroller's
// position as its element leaves the document, and sends no scroll event for it: the view in the pane can't tell. So the
// grid, which moves the element, reads the places before it leaves and puts them back once it is in its new body, before
// the frame paints. The new body can be narrower, its text wrapping anew: a place is the element at the scroller's upper
// edge, not only a distance. The transcript's list keeps its reader's place by the same element as its width changes.

/** What a reader sees first in a scroller: the innermost block at its upper edge, its top from there, its height. */
export type Seen = { readonly first: Element; readonly offset: number; readonly height: number };

/** A scroller's place: its position, and what is seen first in it. */
type Place = {
	readonly scroller: Element;
	readonly top: number;
	readonly left: number;
	readonly atEnd: boolean;
	readonly seen: Seen;
};

/** The scrollers in each pane's element that have scrolled, and their places while the element is out of a body. */
const scrolled = new WeakMap<HTMLElement, Set<Element>>();
const places = new WeakMap<HTMLElement, readonly Place[]>();

/** Notes from now on which scrollers in the pane's `element` scroll. */
export function watchScrollers(element: HTMLElement): void {
	const scrollers = new Set<Element>();
	scrolled.set(element, scrollers);
	const note = ({ target }: Event) => {
		if (!(target instanceof Element) || scrollers.has(target)) return;
		for (const each of scrollers) if (!each.isConnected) scrollers.delete(each);
		scrollers.add(target);
	};
	element.addEventListener("scroll", note, { capture: true, passive: true });
}

/** Reads the places of the scrollers in `element`, about to leave its body. */
export function keepPlaces(element: HTMLElement): void {
	const kept: Place[] = [];
	for (const scroller of scrolled.get(element) ?? []) {
		const { scrollTop: top, scrollLeft: left } = scroller;
		if (!element.contains(scroller) || (top === 0 && left === 0)) continue;
		const atEnd = top > 0 && scroller.scrollHeight - scroller.clientHeight - top <= 1;
		kept.push({ scroller, top, left, atEnd, seen: seenFirst(scroller) });
	}
	places.set(element, kept);
}

/** Puts the scrollers in `element`, now in its new body, back to their places; one at its end to its end. */
export function putBackPlaces(element: HTMLElement): void {
	for (const { scroller, top, left, atEnd, seen } of places.get(element) ?? []) {
		scroller.scrollLeft = left;
		scroller.scrollTop = atEnd ? scroller.scrollHeight : top;
		if (atEnd) continue;
		const moved = movedBy(scroller, seen);
		if (Math.abs(moved) >= 0.5) scroller.scrollTop += moved;
	}
	places.delete(element);
}

/** What the reader sees first in `scroller` now, looked for in `within` (its part at the upper edge, where known). */
export function seenFirst(scroller: Element, within = scroller): Seen {
	const first = firstSeen(scroller, within);
	return { first, offset: topIn(scroller, first), height: first.getBoundingClientRect().height };
}

/**
 * How far `scroller` has to scroll to show `seen` first again. One that started above the edge has the same part of it
 * above again: wrapped into fewer lines, it could lie above the edge whole by its old distance.
 */
export function movedBy(scroller: Element, { first, offset, height }: Seen): number {
	// Not drawn any more: the distance is what is left.
	if (first.getClientRects().length === 0) return 0;
	const part = offset < 0 && height > 0 ? first.getBoundingClientRect().height / height : 1;
	return topIn(scroller, first) - offset * part;
}

/**
 * The innermost block of `within` at `scroller`'s upper edge, or the first one below it. Not a part of a text's lines
 * (a link, a bold word): it can stand lines below the one at the edge, and another number of them once the text wraps
 * anew.
 */
function firstSeen(scroller: Element, within: Element): Element {
	const edge = scroller.getBoundingClientRect().top;
	let first = within;
	for (;;) {
		const next = [...first.children].find((child) => child.getBoundingClientRect().bottom > edge);
		if (next === undefined || getComputedStyle(next).display.startsWith("inline")) return first;
		first = next;
		if (first.getBoundingClientRect().top >= edge) return first;
	}
}

/** The top of `inner` from `scroller`'s upper edge. */
function topIn(scroller: Element, inner: Element): number {
	return inner.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
}
