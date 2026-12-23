// The pane layouts this device keeps: one per session, the session used last first, and no more than `KEPT` of them,
// so the list never grows with every session ever opened. Pure: `use-session-layout.ts` stores it.

import { CONVERSATION, FRESH_LAYOUT } from "./session-layout.ts";
import { groupOf, type PaneNode, parsePaneTree } from "./tree.ts";

/** One session's kept layout. */
export interface KeptLayout {
	readonly session: string;
	readonly tree: PaneNode;
}

/** How many sessions' layouts are kept. */
export const KEPT = 50;

/**
 * `raw` (what the browser's storage held) as kept layouts: an entry that is none, or whose tree lost the conversation,
 * is dropped, so its session shows the fresh layout; `undefined` where `raw` is no list at all.
 */
export function parseKeptLayouts(raw: unknown): readonly KeptLayout[] | undefined {
	if (!Array.isArray(raw)) return undefined;
	return raw
		.flatMap((entry: unknown): KeptLayout[] => {
			if (typeof entry !== "object" || entry === null) return [];
			const { session, tree: stored } = entry as Record<string, unknown>;
			const tree = parsePaneTree(stored);
			if (typeof session !== "string" || tree === undefined || groupOf(tree, CONVERSATION) === undefined) return [];
			return [{ session, tree }];
		})
		.slice(0, KEPT);
}

/** `kept` with `tree` as the layout of `session`, first as the one used last; the ones used longest ago go. */
export function keepLayout(kept: readonly KeptLayout[], session: string, tree: PaneNode): readonly KeptLayout[] {
	return [{ session, tree }, ...kept.filter((each) => each.session !== session)].slice(0, KEPT);
}

/** The layout of `session`: the kept one, else the fresh one. */
export function layoutOf(kept: readonly KeptLayout[], session: string): PaneNode {
	return kept.find((each) => each.session === session)?.tree ?? FRESH_LAYOUT;
}
