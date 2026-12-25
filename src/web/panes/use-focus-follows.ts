// The page's focus following the grid's (after Pi Roam's `useFocusFollows`, apps/roam/plugins/layout/pane-layout.tsx,
// and the pending focus of its pane commands, here one rule): once the grid focuses another pane or rearranges, the
// page's focus goes to the focused pane's body where it is on nothing (a pane moved in the tree lost it), in another
// pane's body, or in a pane now hidden behind another tab, so the next key and the scrolling keys act on the pane the
// grid marks. So does a focus in a popup once the grid focuses another pane: the pane was opened or picked there (the
// command menu, a view's menu, the list of subagents), and the popup closes without a say in where the focus goes. The
// tabs of a group share one body: a focus already on it arrives anew for the pane it now shows, as that may hand it on
// (a terminal takes the keys). A focus elsewhere (a tab, a divider, the rail) stays where it is.

import { type RefObject, useLayoutEffect, useRef } from "react";
import { inPopup } from "../commands/scope.ts";
import type { PaneId, PaneNode } from "./tree.ts";

/** Keeps the page's focus with `focused`, the grid's focused pane, in the grid at `root` showing `tree`. */
export function useFocusFollows(root: RefObject<HTMLElement | null>, tree: PaneNode, focused: PaneId): void {
	const drawn = useRef(false);
	const followed = useRef(focused);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a changed tree may have moved the focused pane's element
	useLayoutEffect(() => {
		const moved = followed.current !== focused;
		followed.current = focused;
		// The grid's first drawing changed nothing: the focus is the page's to place.
		if (!drawn.current) {
			drawn.current = true;
			return;
		}
		const body = [...(root.current?.querySelectorAll<HTMLElement>("[data-pane-body]") ?? [])].find(
			(each) => each.dataset.pane === focused,
		);
		if (body === undefined) return;
		const at = document.activeElement;
		const pane = at?.closest("[data-pane-body]") ?? null;
		const nothing = at === null || at === document.body || at.closest("[data-pane-element][hidden]") !== null;
		const popup = moved && at !== null && inPopup(at);
		const shared = moved && at === body;
		// Focusing what has the focus is no event: it leaves the body first.
		if (shared) body.blur();
		if (nothing || popup || shared || (pane !== null && pane !== body)) body.focus({ preventScroll: true });
	}, [root, tree, focused]);
}
