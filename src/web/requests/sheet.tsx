// The sheet a session's waiting request shows in: a layer over the session's area and no more of the window, dimmed,
// the request's card at its bottom centre (along the bottom edge on a phone). While it shows the session under it
// waits: no key runs a command of the session (a modal command scope, under any popup open over the page), and once a
// card has the focus, what stands beside the layer is inert. Not before: a popup that closes gives the focus back into
// the session, and the card takes it from there (take-focus.ts). Once the sheet goes, the focus goes back to where the
// card took it.

import { createContext, type ReactNode, useCallback, useRef } from "react";
import { ScopeContext, useScope } from "../commands/scope.ts";
import styles from "./sheet.module.css";
import { takeFocus } from "./take-focus.ts";

/** The ref of a card in the sheet, which has it take the focus. */
export const SheetFocus = createContext<(card: HTMLElement | null) => (() => void) | undefined>(() => undefined);

/** The sheet over the element it is mounted in (see the file's head), around a request's card. */
export function Sheet({ children }: { children: ReactNode }) {
	const { scope, ref: mark } = useScope({ modal: "lowest" });
	// Since a first card took the focus: where from, and what is inert.
	const taken = useRef<{ from: Element | null; under: HTMLElement[] }>(undefined);
	const focusIn = useCallback((card: HTMLElement | null) => {
		const layer = card?.closest("[data-request-sheet]");
		const session = layer?.parentElement;
		if (card === null || !session) return;
		return takeFocus(card, session, (from) => {
			if (taken.current !== undefined) return;
			const under = [...session.children].filter(
				(each): each is HTMLElement => each instanceof HTMLElement && each !== layer && !each.inert,
			);
			for (const each of under) each.inert = true;
			taken.current = { from, under };
		});
	}, []);
	const ref = useCallback(
		(layer: HTMLDivElement | null) => {
			if (layer === null) return;
			const unmark = mark(layer);
			return () => {
				unmark();
				if (taken.current === undefined) return;
				const { from, under } = taken.current;
				taken.current = undefined;
				for (const each of under) each.inert = false;
				// A focus the person moved elsewhere (the rail) stays there.
				const now = document.activeElement;
				if ((now === document.body || layer.contains(now)) && from instanceof HTMLElement) from.focus();
			};
		},
		[mark],
	);
	return (
		<ScopeContext value={scope}>
			<div className={styles.layer} data-request-sheet="" ref={ref}>
				<SheetFocus value={focusIn}>{children}</SheetFocus>
			</div>
		</ScopeContext>
	);
}
