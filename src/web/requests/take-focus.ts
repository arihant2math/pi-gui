// When a request's card takes the focus. An agent asks at any time, also while the person is busy with something beside
// the session: a popup over it (the settings, the command menu, a phone's rail) or a text field outside it (a session's
// name in the rail). What they type there, and the Escape that closes it, answers no question, so the card waits until
// they are done.

import { isTextField } from "../commands/key-dispatch.ts";
import { onPopupsChange, underPopup } from "../commands/scope.ts";

/**
 * Moves the focus into `card`, which asks over `session`, as soon as nothing outside the session needs it: to the field
 * its kind marks, else to the card. A tall card stays at its top. `onTake` is then called with what had the focus.
 * The function returned ends the wait.
 */
export function takeFocus(card: HTMLElement, session: Element, onTake: (from: Element | null) => void): () => void {
	let from: Element | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const settle = () => {
		const at = document.activeElement;
		// The person may go into the card on their own: the focus stays where they put it.
		const inside = card.contains(at);
		if (!inside) from = at;
		if (underPopup(card) || (isTextField(at) && !session.contains(at))) return;
		stop();
		if (!inside) (card.querySelector<HTMLElement>("[data-request-focus]") ?? card).focus({ preventScroll: true });
		onTake(from);
	};
	// After what is under way: a popup that closed gives the focus back to where it was first.
	const later = () => {
		clearTimeout(timer);
		timer = setTimeout(settle);
	};
	const unlisten = onPopupsChange(later);
	document.addEventListener("focusin", later);
	document.addEventListener("focusout", later);
	const stop = () => {
		clearTimeout(timer);
		unlisten();
		document.removeEventListener("focusin", later);
		document.removeEventListener("focusout", later);
	};
	settle();
	return stop;
}
