// Where the keyboard's focus goes when what held it in the rail goes away: on to what stands nearest, never to the
// page's body, where a screen reader starts over and keys go nowhere.

/** The links the focus can go on to from the row at `line`, nearest first: the rows after it, those before it, New. */
export function linksAround(line: Element | null | undefined): HTMLElement[] {
	const rail = line?.closest("[data-rail]");
	if (line == null || rail == null) return [];
	const links = [...rail.querySelectorAll<HTMLElement>("[data-rail-row] a[href], [data-rail-new]")];
	const at = links.findIndex((link) => line.contains(link));
	return [...links.slice(at + 1), ...links.slice(0, at).reverse()];
}

/**
 * Called as what may hold the focus goes: once it is gone, a focus left on nothing goes to the first link of `to` that
 * is still there. `to` is read then, so it can find what the same commit brought.
 */
export function passFocus(to: () => (HTMLElement | null | undefined)[]): void {
	// After the commit, and after a second one its layout effects may ask for (the rail lets go of a held row in one).
	queueMicrotask(() => {
		if (document.activeElement === document.body)
			to()
				.find((link) => link?.isConnected)
				?.focus();
	});
}
