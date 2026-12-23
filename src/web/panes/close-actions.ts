// From Pi Roam (apps/roam/plugins/layout/tab-menu.tsx), the close menu's rules alone: an item that can't apply is
// left out, never offered disabled.
//
// What a tab's menu closes. A tab that never closes (Chat) is no close target: its menu offers Close all alone. Three
// ways to close the same set are not offered: a lone closable tab has Close alone.

import type { Pane } from "./pane.ts";
import type { PaneId } from "./tree.ts";

/** One item of a tab's close menu: which it is, and the panes it closes. */
export interface CloseAction {
	readonly kind: "closeTab" | "closeOthers" | "closeRight" | "closeAll";
	readonly closes: readonly PaneId[];
}

/** The close menu of tab `pane` among its group's `tabs`, in order; empty where nothing can close. */
export function closeActions(tabs: readonly Pane[], pane: PaneId): readonly CloseAction[] {
	const index = tabs.findIndex((tab) => tab.pane === pane);
	const all = closable(tabs);
	if (index === -1 || all.length === 0) return [];
	if (!tabs[index].closable) return [{ kind: "closeAll", closes: all }];
	if (all.length === 1) return [{ kind: "closeTab", closes: all }];
	const right = closable(tabs.slice(index + 1));
	return [
		{ kind: "closeTab", closes: [pane] },
		{ kind: "closeOthers", closes: all.filter((other) => other !== pane) },
		...(right.length > 0 ? [{ kind: "closeRight" as const, closes: right }] : []),
		{ kind: "closeAll", closes: all },
	];
}

/** Of `tabs`, the panes the person may close. */
function closable(tabs: readonly Pane[]): readonly PaneId[] {
	return tabs.flatMap((tab) => (tab.closable ? [tab.pane] : []));
}
