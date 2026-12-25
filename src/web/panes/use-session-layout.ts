// A session's layout as the grid reads and changes it: the tree kept on this device (`pi-gui.layouts`), the pane keys
// go to, and the acts on them. The tree is read from the store at each act, so two acts in a row both land.

import { useEffect, useMemo, useRef, useState } from "react";
import { stored, useStored } from "../kit/stored.ts";
import { type KeptLayout, keepLayout, layoutOf, parseKeptLayouts } from "./kept-layouts.ts";
import { paneView } from "./panes.ts";
import { CONVERSATION, focusedPane, viewOf, withoutOthersOfKind, withPaneOpen } from "./session-layout.ts";
import {
	activatePane,
	applyPaneEdit,
	closePanes,
	groupOf,
	type PaneEdit,
	type PaneGroupId,
	type PaneId,
	type PaneNode,
} from "./tree.ts";

/** A session's layout and the acts on it. */
export interface SessionLayout {
	readonly tree: PaneNode;
	/** The pane keys go to: the tab in use of the group focused last. */
	readonly focused: PaneId;
	/** Applies what the person changed in the arrangement. */
	change(edit: PaneEdit): void;
	/** Shows `pane` in its group and gives it the focus. */
	focus(pane: PaneId): void;
	/**
	 * Opens `pane` with the focus, `from` being the group whose "+" asked (none: wherever the last view went). A view
	 * with one pane a session (`single`) loses the one it had.
	 */
	open(pane: PaneId, from?: PaneGroupId): void;
	/** Closes `panes`, never the conversation; the focus moves on where its pane closed. */
	close(panes: readonly PaneId[]): void;
}

/** The layouts kept on this device, the session used last first. */
export const keptLayouts = stored<readonly KeptLayout[]>("pi-gui.layouts", [], parseKeptLayouts);

/** The layout of `session` (see the file's head). */
export function useSessionLayout(session: string): SessionLayout {
	const [kept] = useStored(keptLayouts);
	const tree = layoutOf(kept, session);
	const [last, setLast] = useState(CONVERSATION);
	// The group that last took a view: where the next one opens.
	const beside = useRef<PaneGroupId | undefined>(undefined);
	// A session shown again is one used last, so its layout outlives those of sessions not looked at since.
	useEffect(() => {
		const all = keptLayouts.read();
		const at = all.findIndex((each) => each.session === session);
		if (at > 0) keptLayouts.write(keepLayout(all, session, all[at].tree));
	}, [session]);
	const acts = useMemo(() => {
		const edit = (change: (tree: PaneNode) => PaneNode): PaneNode => {
			const all = keptLayouts.read();
			const before = layoutOf(all, session);
			const after = change(before);
			if (after !== before) keptLayouts.write(keepLayout(all, session, after));
			return after;
		};
		return {
			change: (change: PaneEdit) => {
				edit((before) => applyPaneEdit(before, change));
			},
			focus: (pane: PaneId) => {
				edit((before) => (groupOf(before, pane)?.active === pane ? before : activatePane(before, pane)));
				setLast(pane);
			},
			open: (pane: PaneId, from?: PaneGroupId) => {
				const group = groupOf(
					edit((before) => {
						const opened = withPaneOpen(before, pane, from ?? beside.current);
						return paneView(viewOf(pane).kind)?.single === true ? withoutOthersOfKind(opened, pane) : opened;
					}),
					pane,
				);
				if (group !== undefined && !group.tabs.includes(CONVERSATION)) beside.current = group.paneGroup;
				setLast(pane);
			},
			close: (panes: readonly PaneId[]) => {
				const before = layoutOf(keptLayouts.read(), session);
				const gone = panes.filter((pane) => pane !== CONVERSATION && groupOf(before, pane) !== undefined);
				if (gone.length === 0) return;
				edit(() => closePanes(before, gone, undefined).tree);
				setLast((pane) => closePanes(before, gone, focusedPane(before, pane)).focus ?? CONVERSATION);
			},
		};
	}, [session]);
	return useMemo(() => ({ tree, focused: focusedPane(tree, last), ...acts }), [tree, last, acts]);
}
