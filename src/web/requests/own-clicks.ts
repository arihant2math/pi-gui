// Which clicks on a request's card are meant for its question. A card may appear under the pointer: the next question
// takes the place of the one just answered, its buttons where the last one's were. The second click of a double-click
// then lands on a question nobody has read, so a click counts only if its press, and the run of clicks that press
// belongs to, began on this card and after the card had stood for a moment.

/** How long a card stands before a press on it counts, in ms: the time most systems give a double-click. */
export const SETTLES_AFTER = 500;

/** What is read of a mouse event: its place in a run of clicks (0 for a click made by a key), and when it happened. */
type Press = Pick<MouseEvent, "detail" | "timeStamp">;

/** The clicks of a card that appeared at `shownAt`, on the clock of `performance.now()` (see the file's head). */
export class OwnClicks {
	readonly #shownAt: number;
	/** When the run of clicks under way began; undefined while none has begun on the card. */
	#began: number | undefined;

	constructor(shownAt: number) {
		this.#shownAt = shownAt;
	}

	/** The pointer was pressed on the card. */
	pressed({ detail, timeStamp }: Press): void {
		if (detail <= 1) this.#began = timeStamp;
	}

	/** Whether a click on the card is meant for it. A key's click is: the focus is on a button only if moved there. */
	has({ detail }: Pick<Press, "detail">): boolean {
		return detail === 0 || (this.#began !== undefined && this.#began - this.#shownAt >= SETTLES_AFTER);
	}
}
