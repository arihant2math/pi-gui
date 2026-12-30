// A session's pane grid (after Pi Roam's `PaneLayout`, apps/roam/plugins/layout/pane-layout.tsx, and its coding app's
// session area): the conversation first, titled "Chat" and never closed, and beside it the registered views the
// session has open. Its form is the viewport's: splits and tabs from 48rem, one pane at a time under chips on a
// phone; both show the same tree, kept per session on this device.

import { memo, type ReactNode, useEffect, useMemo, useRef } from "react";
import type { PaneState } from "../../protocol/session.ts";
import { ViewBoundary } from "../app/view-boundary.tsx";
import { useNarrowViewport } from "../kit/viewport.ts";
import { AddView } from "./add-view.tsx";
import { messages } from "./messages.ts";
import type { Pane } from "./pane.ts";
import { PaneChips } from "./pane-chips.tsx";
import { PaneContents, usePaneElements } from "./pane-hosts.tsx";
import { PaneSplits } from "./pane-splits.tsx";
import { type Panes, PanesContext, type PaneTarget, paneView, usePaneTargets } from "./panes.ts";
import { CONVERSATION, paneId, panesInSight, viewOf } from "./session-layout.ts";
import styles from "./session-panes.module.css";
import { groupOf, groupsOf, type PaneGroupId, type PaneId, panesOf, zoomedGroup } from "./tree.ts";
import { useFocusFollows } from "./use-focus-follows.ts";
import { usePaneCommands } from "./use-pane-commands.ts";
import { useSessionLayout } from "./use-session-layout.ts";
import { showGrid } from "./window-state.ts";

/**
 * A session's pane grid: the conversation first, registered views beside it. Provides `PanesContext` to everything
 * inside, the conversation too. A memo: the session's screen draws again with every token of a streaming answer.
 */
export const SessionPanes = memo(function SessionPanes({
	session,
	conversation,
}: {
	session: string;
	conversation: ReactNode;
}): ReactNode {
	// Another session is another grid: no pane's content or focus carries over.
	return <Grid conversation={conversation} key={session} session={session} />;
});

function Grid({ session, conversation }: { session: string; conversation: ReactNode }) {
	const layout = useSessionLayout(session);
	const { tree, focused, open, close, change } = layout;
	const narrow = useNarrowViewport();
	const root = useRef<HTMLDivElement>(null);
	const order = panesOf(tree);
	const targets = usePaneTargets(session);
	// Shown: on a phone the focused pane alone, else each group's tab in use; a pane not shown is mounted only where
	// it is kept.
	const shown = narrow ? [focused] : groupsOf(tree).map((group) => group.active);
	const panes = new Map(
		order.map((pane) => [pane, drawn(pane, session, conversation, targets, shown.includes(pane))]),
	);
	const mounted = order.filter((pane) => shown.includes(pane) || panes.get(pane)?.keepMounted === true);
	const elementOf = usePaneElements(mounted);
	usePaneCommands(layout, panes, !narrow);
	useFocusFollows(root, tree, focused);
	// What the agent's `gui_state` reads of this grid. A pane in sight is mounted, so it has its element.
	useEffect(
		() =>
			showGrid(session, () => {
				const inSight = panesInSight(tree, focused, narrow);
				return panesOf(tree).map((pane): PaneState => {
					const state = { visible: inSight.includes(pane), focused: pane === focused };
					if (pane === CONVERSATION) return { pane: "conversation", ...state };
					const { kind, target } = viewOf(pane);
					const selection = state.visible ? paneView(kind)?.selection?.(elementOf(pane)) : undefined;
					return { pane: kind, target, ...state, selection };
				});
			}),
		[session, tree, focused, narrow, elementOf],
	);
	// The focus moved to a pane of another group: the zoom ends.
	const leftZoom = zoomedGroup(tree)?.tabs.includes(focused) === false;
	useEffect(() => {
		if (leftZoom) change({ kind: "zoom", pane: null });
	}, [leftZoom, change]);
	const api = useMemo<Panes>(
		() => ({
			open: (kind, target) => open(paneId(kind, target)),
			close: (kind, target) => close([paneId(kind, target)]),
		}),
		[open, close],
	);
	const kinds = new Set(order.map((pane) => viewOf(pane).kind));
	// The conversation's band spreads the views out: a session with nothing else open has the room, and a view opens
	// beside its group whichever is pressed.
	const chat = groupOf(tree, CONVERSATION)?.paneGroup;
	const groupEnd = (group: PaneGroupId) => (
		<AddView
			onAdd={(kind, target) => open(paneId(kind, target), group)}
			open={kinds}
			panes={order}
			spread={!narrow && group === chat}
			targets={targets}
		/>
	);
	const Form = narrow ? PaneChips : PaneSplits;
	return (
		<PanesContext value={api}>
			<div className={styles.grid} data-form={narrow ? "chips" : "splits"} data-pane-grid="" ref={root}>
				<Form elementOf={elementOf} groupEnd={groupEnd} layout={layout} mounted={mounted} panes={panes} />
				{/* After the form: a body holds its panes' elements before the panes' own effects run. */}
				<PaneContents elementOf={elementOf} focused={focused} mounted={mounted} panes={panes} />
			</div>
		</PanesContext>
	);
}

/** Pane `pane` of `session` as the grid draws it: the conversation, a registered view, or the words for a view gone. */
function drawn(
	pane: PaneId,
	session: string,
	conversation: ReactNode,
	targets: ReadonlyMap<string, readonly PaneTarget[]>,
	shown: boolean,
): Pane {
	// The conversation's draft and place live in the page: it stays mounted behind another tab.
	if (pane === CONVERSATION) {
		return { pane, title: messages.chat, closable: false, keepMounted: true, content: conversation };
	}
	const { kind, target } = viewOf(pane);
	const view = paneView(kind);
	if (view === undefined) {
		const content = <p className={styles.unavailable}>{messages.viewNotAvailable}</p>;
		return { pane, title: messages.notAvailable, closable: true, keepMounted: false, content };
	}
	return {
		pane,
		// A view with a pane per target names each pane by its target.
		title: targets.get(kind)?.find((each) => each.target === target)?.title ?? view.title,
		icon: view.icon,
		closable: true,
		keepMounted: view.keepMounted === true,
		content: (
			<ViewBoundary code={[pane]}>
				<view.component session={session} shown={shown} target={target} />
			</ViewBoundary>
		),
	};
}
