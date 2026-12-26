// A session's layout as a pane tree: the conversation's pane, which never closes, and the panes of registered views,
// each named by its kind and target, with the rule for where a newly opened one goes. Pure: the hook over it is
// `use-session-layout.ts`.

import {
	activatePane,
	closePanes,
	groupOf,
	groupsOf,
	openPane,
	type PaneGroupId,
	type PaneId,
	type PaneNode,
	panesOf,
	paneTree,
	zoomedGroup,
} from "./tree.ts";

/** The conversation's pane: in every session's layout, never closed. A view's pane starts with its kind, so none is it. */
export const CONVERSATION = ":conversation" as PaneId;

/** What a session shows before anything opened in it: the conversation alone. */
export const FRESH_LAYOUT: PaneNode = paneTree([CONVERSATION]);

/** The conversation's share of the width when the first view splits off to its right. */
const CONVERSATION_SHARE = 0.6;

/** The pane of a view: its kind, then its target after a colon where it has one (no kind holds a colon). */
export function paneId(kind: string, target: string | undefined): PaneId {
	return (target === undefined ? kind : `${kind}:${target}`) as PaneId;
}

/** The view a pane shows: the kind and target `paneId` joined. */
export function viewOf(pane: PaneId): { kind: string; target: string | undefined } {
	const colon = pane.indexOf(":");
	if (colon === -1) return { kind: pane, target: undefined };
	return { kind: pane.slice(0, colon), target: pane.slice(colon + 1) };
}

/**
 * `tree` with `pane` opened, shown in its group: where it is already; else as a tab of group `preferred` (the one a
 * "+" was pressed in, or the one that last took a view) where the tree has it and it doesn't hold the conversation;
 * else of the first group without the conversation; else, the conversation's group being the only one, in a new group
 * to its right, the conversation keeping `CONVERSATION_SHARE`.
 */
export function withPaneOpen(tree: PaneNode, pane: PaneId, preferred: PaneGroupId | undefined): PaneNode {
	if (groupOf(tree, pane) !== undefined) return activatePane(tree, pane);
	const beside = groupsOf(tree).filter((group) => !group.tabs.includes(CONVERSATION));
	const into = beside.find((group) => group.paneGroup === preferred) ?? beside[0];
	const opened = openPane(tree, pane, CONVERSATION, into?.paneGroup);
	if (into !== undefined || opened.kind !== "split") return opened;
	return { ...opened, sizes: [CONVERSATION_SHARE, 1 - CONVERSATION_SHARE] };
}

/**
 * The panes of `tree` in sight: each group's tab in use, the zoomed group's alone where one is zoomed; on a phone
 * (`narrow`), which shows one pane at a time, `focused` alone.
 */
export function panesInSight(tree: PaneNode, focused: PaneId, narrow: boolean): readonly PaneId[] {
	if (narrow) return [focused];
	const zoomed = zoomedGroup(tree);
	return (zoomed === undefined ? groupsOf(tree) : [zoomed]).flatMap((group) => group.active ?? []);
}

/** `tree` without the other panes of the kind of `pane`: what opening a view with one pane a session leaves. */
export function withoutOthersOfKind(tree: PaneNode, pane: PaneId): PaneNode {
	const { kind } = viewOf(pane);
	const others = panesOf(tree).filter((each) => each !== pane && viewOf(each).kind === kind);
	return others.length === 0 ? tree : closePanes(tree, others, undefined).tree;
}

/**
 * The pane keys go to in `tree`: the tab in use of the group holding `last`, the pane focused last; the conversation's
 * group's where `last` has closed.
 */
export function focusedPane(tree: PaneNode, last: PaneId): PaneId {
	return (groupOf(tree, last) ?? groupOf(tree, CONVERSATION))?.active ?? CONVERSATION;
}
