// Where a pane's scrollers stand, kept over the pane's element moving to another body. The browser forgets a scroller's
// position as its element leaves the document, and sends no scroll event for it: the view in the pane can't tell. So the
// grid, which moves the element, reads the places before it leaves and puts them back once it is in its new body, before
// the frame paints. The new body can be narrower, its text wrapping anew: a place is the element at the scroller's upper
// edge, not only a distance.

/** A scroller's place: its position, and the innermost element at its upper edge with that one's top from the edge. */
type Place = {
	readonly scroller: Element;
	readonly top: number;
	readonly left: number;
	readonly atEnd: boolean;
	readonly first: Element;
	readonly offset: number;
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
		const first = firstSeen(scroller);
		kept.push({ scroller, top, left, atEnd, first, offset: topIn(scroller, first) });
	}
	places.set(element, kept);
}

/** Puts the scrollers in `element`, now in its new body, back to their places; one at its end to its end. */
export function putBackPlaces(element: HTMLElement): void {
	for (const { scroller, top, left, atEnd, first, offset } of places.get(element) ?? []) {
		scroller.scrollLeft = left;
		scroller.scrollTop = atEnd ? scroller.scrollHeight : top;
		// Not drawn any more: the distance is what is left.
		if (atEnd || first.getClientRects().length === 0) continue;
		const moved = topIn(scroller, first) - offset;
		if (Math.abs(moved) >= 0.5) scroller.scrollTop += moved;
	}
	places.delete(element);
}

/** The innermost element at `scroller`'s upper edge, or the first one below it. */
function firstSeen(scroller: Element): Element {
	const edge = scroller.getBoundingClientRect().top;
	let first = scroller;
	for (;;) {
		const next = [...first.children].find((child) => child.getBoundingClientRect().bottom > edge);
		if (next === undefined) return first;
		first = next;
		if (first.getBoundingClientRect().top >= edge) return first;
	}
}

/** The top of `inner` from `scroller`'s upper edge. */
function topIn(scroller: Element, inner: Element): number {
	return inner.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
}
