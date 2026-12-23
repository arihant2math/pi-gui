// The sheet a session's waiting request shows in: a layer over the session's area and no more of the window, dimmed,
// the request's card at its bottom centre (along the bottom edge on a phone). While it shows the session under it
// waits: what stands beside the layer is inert, and a key pressed in the sheet runs no command of the session (a modal
// command scope). Once it goes, the focus goes back to where it was.

import { type ReactNode, useCallback, useState } from "react";
import { ScopeContext, useScope } from "../commands/scope.ts";
import styles from "./sheet.module.css";

/** The sheet over the element it is mounted in (see the file's head), around a request's card. */
export function Sheet({ children }: { children: ReactNode }) {
	const { scope, ref: mark } = useScope({ modal: true });
	// Read before the card inside takes the focus, which a child does ahead of any effect here.
	const [focused] = useState(() => document.activeElement);
	const ref = useCallback(
		(layer: HTMLDivElement | null) => {
			if (layer === null) return;
			const unmark = mark(layer);
			const under = [...(layer.parentElement?.children ?? [])].filter(
				(each): each is HTMLElement => each instanceof HTMLElement && each !== layer && !each.inert,
			);
			for (const each of under) each.inert = true;
			return () => {
				unmark();
				for (const each of under) each.inert = false;
				// A focus the person moved elsewhere (the rail) stays there.
				const now = document.activeElement;
				if ((now === document.body || layer.contains(now)) && focused instanceof HTMLElement) focused.focus();
			};
		},
		[mark, focused],
	);
	return (
		<ScopeContext value={scope}>
			<div className={styles.layer} data-request-sheet="" ref={ref}>
				{children}
			</div>
		</ScopeContext>
	);
}
