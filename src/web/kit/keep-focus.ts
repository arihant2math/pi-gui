// A press that leaves the focus where it is: a button beside a text field (the composer's controls) acts without
// taking the caret out of the text, so a phone's keyboard stays up and nothing moves under the tap.

import type { SyntheticEvent } from "react";

/** The middle button, in a pointer or mouse event's `button`. */
const MIDDLE = 1;

/** Put on a control's `onPointerDown` and `onMouseDown`: its press keeps the focus where it was. */
export function keepFocus(event: SyntheticEvent): void {
	event.preventDefault();
}

const CONTROL = "button, a[href]";
/** What takes text, with the space around it that belongs to it: the message field's frame, a terminal's screen. */
const FIELD = "input, textarea, [contenteditable], [data-composer-field], [data-terminal]";

/**
 * Keeps a middle click outside a field from pasting. Chrome on Linux pastes the selected text on the middle button's
 * release, wherever that is, into the field with the focus: the one a press on a control left it in. Call it once.
 */
export function keepPasteInFields(): void {
	const release = (event: PointerEvent) => {
		if (event.button !== MIDDLE || !(event.target instanceof Element)) return;
		// The nearest of the two: a control inside a field's frame is a control.
		if (event.target.closest(`${CONTROL}, ${FIELD}`)?.matches(FIELD) !== true) event.preventDefault();
	};
	// Not mouseup, which a press prevented on pointerdown never brings. Links still open, and tabs close: auxclick comes.
	addEventListener("pointerup", release, true);
}
