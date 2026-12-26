// The text the person selected in a canvas, for the agent's `gui_state`: the page's last selection of text, where it
// lay wholly in what one canvas shows. Going on to write a message sets a caret elsewhere, which leaves it; a press in
// that canvas, or text selected anywhere else, ends it. Its two ends are kept as a range, which follows the document:
// once the text between them is no longer what was selected (the canvas changed, its pane closed), it is gone. Nothing
// else selected on the page is ever noted: not the conversation, a field, a terminal, or a page in a canvas's frame,
// whose selection is its own document's.

/** The selection noted last: its ends, the text as the person's selection read, and the text between its ends then. */
let noted: { range: Range; text: string; raw: string } | undefined;

/** The element holding what a canvas shows (`CanvasView`) that `node` is in, if it is in one. */
function viewOf(node: Node): Element | null {
	return (node instanceof Element ? node : node.parentElement)?.closest("[data-canvas-view]") ?? null;
}

function note(): void {
	const selection = getSelection();
	if (selection === null || selection.rangeCount === 0) return;
	const range = selection.getRangeAt(0);
	const view = viewOf(range.commonAncestorContainer);
	if (selection.isCollapsed) {
		if (noted !== undefined && view === viewOf(noted.range.commonAncestorContainer)) noted = undefined;
	} else if (view === null) noted = undefined;
	else noted = { range: range.cloneRange(), text: selection.toString(), raw: range.toString() };
}

/** Notes the person's selections in canvases for the page's life; the function answered stops it. */
export function followSelection(): () => void {
	document.addEventListener("selectionchange", note);
	return () => document.removeEventListener("selectionchange", note);
}

/** The text selected in the canvas whose pane's element is `element`, while it is still what the canvas shows there. */
export function canvasSelection(element: HTMLElement): string | undefined {
	if (noted === undefined || !element.contains(noted.range.commonAncestorContainer)) return undefined;
	return noted.range.toString() === noted.raw && noted.text !== "" ? noted.text : undefined;
}
