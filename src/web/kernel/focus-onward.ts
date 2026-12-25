// Where the keyboard's focus goes when what held it leaves its pane: in the Kernel pane a task that is gone takes its
// Cancel with it, a kernel that ended its Reset; in the Terminals pane's list an ended terminal its ×. Left alone, the
// focus would fall to the page's body and Tab begin at the top of the window.

import { type RefObject, useLayoutEffect } from "react";
import { inPopup } from "../commands/scope.ts";
import { isTouch } from "../conversation/composer/touch.ts";

/**
 * When the component drawing `part` leaves with the focus in it, or in the popup it opened, the focus goes on to the
 * nearest of its siblings' buttons, those after it first; with none left to the pane's body, which hands it to the
 * terminal while that shows. By touch it stays off the terminal, where it would raise the keyboard.
 */
export function useFocusOnward(part: RefObject<HTMLElement | null>): void {
	useLayoutEffect(
		() => () => {
			const held = document.activeElement;
			const own = part.current;
			if (held === null || own === null || !(own.contains(held) || inPopup(held))) return;
			const siblings = [...(own.parentElement?.children ?? [])];
			const at = siblings.indexOf(own);
			const onward = [...siblings.slice(at + 1), ...siblings.slice(0, at).reverse()].flatMap(
				(sibling) => sibling.querySelector<HTMLElement>(":scope > button") ?? [],
			);
			const body = own.closest<HTMLElement>("[data-pane-body]");
			if (body !== null && !isTouch()) onward.push(body);
			// After the commit that takes the part away. A popup that stays, not this part's, keeps the focus.
			queueMicrotask(() => {
				if (document.activeElement === document.body)
					onward.find((each) => each.isConnected)?.focus({ preventScroll: true });
			});
		},
		[part],
	);
}
