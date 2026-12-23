// A session's entries as a tree, the way pi's own tree reads them (`SessionManager.getTree`): each entry under its
// parent, children oldest first, an entry whose parent is missing a root of its own, and each entry's label the
// latest one set on it. Pure.

import type { ToolCall } from "@earendil-works/pi-ai";
import type { SessionEntry } from "../../../protocol/session.ts";

/** One entry of the tree. */
export interface TreeNode {
	readonly entry: SessionEntry;
	readonly parent: TreeNode | undefined;
	readonly children: readonly TreeNode[];
	/** pi's bookmark on the entry, and when it was set. */
	readonly label: string | undefined;
	readonly labelAt: string | undefined;
}

/** A session's tree. */
export interface SessionTree {
	readonly roots: readonly TreeNode[];
	readonly byId: ReadonlyMap<string, TreeNode>;
	/** Every tool call an answer made, by its id: a tool result's row shows its call's words. */
	readonly calls: ReadonlyMap<string, ToolCall>;
}

type Building = { -readonly [K in keyof TreeNode]: TreeNode[K] } & { children: Building[] };

const kept = new WeakMap<readonly SessionEntry[], SessionTree>();

/** The tree of `entries` (a session's, in file order). The same tree for the same array. */
export function treeOf(entries: readonly SessionEntry[]): SessionTree {
	let tree = kept.get(entries);
	if (tree === undefined) {
		tree = build(entries);
		kept.set(entries, tree);
	}
	return tree;
}

function build(entries: readonly SessionEntry[]): SessionTree {
	const byId = new Map<string, Building>();
	const calls = new Map<string, ToolCall>();
	const labels = new Map<string, { label: string; at: string }>();
	for (const entry of entries) {
		byId.set(entry.id, { entry, parent: undefined, children: [], label: undefined, labelAt: undefined });
		if (entry.type === "label") {
			if (entry.label) labels.set(entry.targetId, { label: entry.label, at: entry.timestamp });
			else labels.delete(entry.targetId);
		} else if (entry.type === "message" && entry.message.role === "assistant") {
			for (const part of entry.message.content) if (part.type === "toolCall") calls.set(part.id, part);
		}
	}
	const roots: Building[] = [];
	for (const node of byId.values()) {
		const label = labels.get(node.entry.id);
		node.label = label?.label;
		node.labelAt = label?.at;
		const { id, parentId } = node.entry;
		const parent = parentId === null || parentId === id ? undefined : byId.get(parentId);
		if (parent === undefined) roots.push(node);
		else {
			node.parent = parent;
			parent.children.push(node);
		}
	}
	for (const node of byId.values()) {
		if (node.children.length > 1) node.children.sort((a, b) => at(a) - at(b));
	}
	return { roots, byId, calls };
}

function at(node: TreeNode): number {
	return Date.parse(node.entry.timestamp);
}

/** The ids from the root to `leafId`, the leaf's own included: the path the conversation shows. */
export function pathTo(tree: SessionTree, leafId: string | null): ReadonlySet<string> {
	const path = new Set<string>();
	for (let node = leafId === null ? undefined : tree.byId.get(leafId); node !== undefined; node = node.parent) {
		// A tree has no cycles; a damaged file must not loop.
		if (path.has(node.entry.id)) break;
		path.add(node.entry.id);
	}
	return path;
}
