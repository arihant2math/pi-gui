// What selecting an entry of the tree does, by pi's rules (`resolveTreeNavigationTarget`, `navigateTree` and
// `collectEntriesForBranchSummary`). Pure.

import type { SessionEntry } from "../../../protocol/session.ts";
import { textOf } from "../../conversation/model/content.ts";
import { pathTo, type SessionTree } from "./nodes.ts";

/**
 * Where the leaf lands when `entry` is selected: a message of the person's, or one an extension sent in their place,
 * sends it to the entry before, so the message can be edited and sent again; any other entry becomes the leaf.
 */
export function landingOf(entry: SessionEntry): string | null {
	const resent = (entry.type === "message" && entry.message.role === "user") || entry.type === "custom_message";
	return resent ? entry.parentId : entry.id;
}

/**
 * Whether `entry` only keeps state beside the conversation (the model, a label, an extension's data, the system
 * prompt): only the tree's "all" filter shows it, and a leaf that stands on one stands, to a person, on the entry
 * before it.
 */
export function isState(entry: SessionEntry): boolean {
	return (
		(entry.type === "message" && entry.message.role === "system") ||
		entry.type === "label" ||
		entry.type === "context_edit" ||
		entry.type === "custom" ||
		entry.type === "model_change" ||
		entry.type === "thinking_level_change" ||
		entry.type === "session_info" ||
		entry.type === "usage"
	);
}

/**
 * Where the conversation stands: the leaf, or, when the leaf only keeps state (a label just set becomes the leaf),
 * the nearest entry before it that doesn't. `null` before everything.
 */
export function standingAt(tree: SessionTree, leafId: string | null): string | null {
	let node = leafId === null ? undefined : tree.byId.get(leafId);
	while (node !== undefined && isState(node.entry)) node = node.parent;
	return node?.entry.id ?? null;
}

/** Whether selecting `entry` changes nothing: the conversation stands on it and stays there. */
export function isHere(tree: SessionTree, entry: SessionEntry, leafId: string | null): boolean {
	return landingOf(entry) === entry.id && (entry.id === leafId || entry.id === standingAt(tree, leafId));
}

/**
 * How much a move of the leaf from `from` to `to` leaves behind: the entries from the old leaf back to where the two
 * paths part, which are what pi summarizes, counting those that say something. None when the move only goes on along
 * the old leaf's own path, or leaves nothing but state.
 */
export function leftBehind(tree: SessionTree, from: string | null, to: string | null): number {
	if (from === null) return 0;
	const kept = pathTo(tree, to);
	let count = 0;
	for (let node = tree.byId.get(from); node !== undefined && !kept.has(node.entry.id); node = node.parent) {
		if (!isState(node.entry)) count++;
	}
	return count;
}

/** Whether a new session can start before `entry`: pi forks before a message of the person's that has text. */
export function isForkPoint(entry: SessionEntry): boolean {
	return entry.type === "message" && entry.message.role === "user" && textOf(entry.message.content) !== "";
}
