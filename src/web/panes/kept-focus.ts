// The page's focus in a pane, kept over the pane's element moving to another body. The browser takes the focus off an
// element that leaves the document, and an editable element's caret with it. So the grid, which moves the element,
// notes both before it leaves and puts them back once it is in its new body.

/** What had the focus, and the caret or selection of an editable element (a field keeps its own). */
type Focus = { readonly on: HTMLElement; readonly selection: readonly [Node, number, Node, number] | undefined };

/** The focus in each pane's element while the element is out of a body. */
const kept = new WeakMap<HTMLElement, Focus>();

/** Notes the focus in `element`, about to leave its body. */
export function keepFocus(element: HTMLElement): void {
	const on = document.activeElement;
	if (on instanceof HTMLElement && element.contains(on)) kept.set(element, { on, selection: selectionIn(on) });
}

/** Gives the focus in `element`, now in its new body, back to what had it, unless something else took it since. */
export function putBackFocus(element: HTMLElement): void {
	const focus = kept.get(element);
	kept.delete(element);
	if (focus === undefined || document.activeElement !== document.body) return;
	focus.on.focus({ preventScroll: true });
	if (focus.selection !== undefined) getSelection()?.setBaseAndExtent(...focus.selection);
}

/** The selection's two ends in the editable element `on`. */
function selectionIn(on: HTMLElement): Focus["selection"] {
	const selection = getSelection();
	if (!on.isContentEditable || selection === null) return undefined;
	const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
	if (anchorNode === null || focusNode === null) return undefined;
	if (!on.contains(anchorNode) || !on.contains(focusNode)) return undefined;
	return [anchorNode, anchorOffset, focusNode, focusOffset];
}
