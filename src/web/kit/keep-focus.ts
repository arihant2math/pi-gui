// A press that leaves the focus where it is: a button beside a text field (the composer's controls) acts without
// taking the caret out of the text, so a phone's keyboard stays up and nothing moves under the tap.

import type { SyntheticEvent } from "react";

/** Put on a control's `onPointerDown` and `onMouseDown`: its press keeps the focus where it was. */
export function keepFocus(event: SyntheticEvent): void {
	event.preventDefault();
}
