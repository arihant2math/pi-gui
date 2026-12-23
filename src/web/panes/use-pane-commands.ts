// The pane commands' handlers (after Pi Roam's `usePaneCommands`, apps/roam/plugins/layout/pane-commands.tsx). Each
// acts on the focused pane and is handled only where it applies: a move of the focus or of the tab only toward a
// neighbouring group; a split only while the tab shares its group (alone, nothing would be left there); the tab
// commands only in a group of two tabs or more; a close only where the pane may close; a zoom only among several
// groups. On a phone one pane shows at a time and none is handled.

import { useCommand } from "../commands/commands.ts";
import type { PanesById } from "./pane.ts";
import {
	ClosePane,
	FocusPane,
	GoToTab,
	MovePane,
	NextTab,
	PreviousTab,
	SplitDown,
	SplitRight,
	ZoomPane,
} from "./pane-commands.ts";
import { groupOf, groupsOf, neighbourOf, type PaneDirection, type PaneEdge } from "./tree.ts";
import type { SessionLayout } from "./use-session-layout.ts";

/** Handles the pane commands for `layout` while `enabled` (the desktop's form shows). */
export function usePaneCommands(layout: SessionLayout, panes: PanesById, enabled: boolean): void {
	const { tree, focused } = layout;
	const group = enabled ? groupOf(tree, focused) : undefined;
	const neighbour = (direction: PaneDirection) =>
		group === undefined ? undefined : neighbourOf(tree, focused, direction);
	const focusTo = (direction: PaneDirection) => {
		const shown = neighbour(direction)?.active;
		return shown === undefined || shown === null ? undefined : () => layout.focus(shown);
	};
	const moveTo = (direction: PaneDirection) => {
		const to = neighbour(direction);
		if (to === undefined) return undefined;
		return () => layout.change({ kind: "move", pane: focused, paneGroup: to.paneGroup, before: null });
	};
	useCommand(FocusPane.left, focusTo("left"));
	useCommand(FocusPane.right, focusTo("right"));
	useCommand(FocusPane.up, focusTo("up"));
	useCommand(FocusPane.down, focusTo("down"));
	useCommand(MovePane.left, moveTo("left"));
	useCommand(MovePane.right, moveTo("right"));
	useCommand(MovePane.up, moveTo("up"));
	useCommand(MovePane.down, moveTo("down"));
	const shared = group !== undefined && group.tabs.length > 1 ? group : undefined;
	const split = (edge: PaneEdge) => {
		if (shared === undefined) return undefined;
		return () => layout.change({ kind: "split", pane: focused, paneGroup: shared.paneGroup, edge });
	};
	useCommand(SplitRight, split("right"));
	useCommand(SplitDown, split("bottom"));
	useCommand(
		ClosePane,
		group !== undefined && panes.get(focused)?.closable === true ? () => layout.close([focused]) : undefined,
	);
	useCommand(
		ZoomPane,
		group !== undefined && groupsOf(tree).length > 1
			? () => layout.change({ kind: "zoom", pane: group.zoomed === true ? null : focused })
			: undefined,
	);
	const step = (by: -1 | 1) => {
		if (shared === undefined) return undefined;
		const { tabs } = shared;
		return () => layout.focus(tabs[(tabs.indexOf(focused) + by + tabs.length) % tabs.length]);
	};
	useCommand(PreviousTab, step(-1));
	useCommand(NextTab, step(1));
	for (const [at, command] of GoToTab.entries()) {
		const pane = shared?.tabs[at];
		// biome-ignore lint/correctness/useHookAtTopLevel: nine commands for the page's life, so the hooks' order never changes
		useCommand(command, pane === undefined || pane === focused ? undefined : () => layout.focus(pane));
	}
}
