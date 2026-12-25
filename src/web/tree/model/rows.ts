// The session tree's rows, by the rules of pi's own tree (`TreeList` in pi's tree-selector.ts): the order (the branch
// that holds the leaf first), what each filter shows, the search, folded branches, and where each row stands
// (indentation and joins, worked out over the rows that show, so a hidden entry leaves no gap). Pure.

import { isState } from "./moves.ts";
import { pathTo, type SessionTree, type TreeNode } from "./nodes.ts";
import { type EntryWords, entryWords, searchText } from "./words.ts";

/** pi's tree filters, in the order its cycle goes through them. */
export const TREE_FILTERS = ["default", "no-tools", "user-only", "labeled-only", "all"] as const;

/** Which entries the tree shows. */
export type TreeFilter = (typeof TREE_FILTERS)[number];

/** What the person set on the tree. */
export interface TreeView {
	readonly filter: TreeFilter;
	/** Words that a row must all hold. */
	readonly query: string;
	/** The entries whose branches are folded. */
	readonly folded: ReadonlySet<string>;
}

/**
 * What stands in one indentation column of a row: a branch passing by, or the row's own join to its branch point.
 * `outer` stands for all the columns a row leaves out, whether or not a branch passes by in them: without it a deep row
 * would look like one of the outermost. `start` is a tee whose line begins here, its branch point's row leaving out
 * other columns.
 */
export type Guide = "none" | "rail" | "tee" | "corner" | "outer" | "start";

/** One row of the tree. */
export interface TreeRow {
	readonly id: string;
	readonly node: TreeNode;
	readonly words: EntryWords;
	/** How many columns deep it stands. */
	readonly depth: number;
	/** One per indentation column it draws, from the start: as many as `depth`, or fewer (`MAX_GUIDES`). */
	readonly guides: readonly Guide[];
	/** On the way from the root to the leaf. */
	readonly onPath: boolean;
	/** Where the conversation goes on: the leaf's row, or the nearest row before a leaf that doesn't show. */
	readonly here: boolean;
	/** Starts a branch segment that can fold: a branch point's child or one of several roots, with rows under it. */
	readonly foldable: boolean;
	readonly folded: boolean;
	/** How many rows its fold hides. */
	readonly hidden: number;
}

/** The rows that show, and how they hang together. */
export interface TreeRows {
	readonly rows: readonly TreeRow[];
	readonly indexOf: ReadonlyMap<string, number>;
	/** Each row's nearest ancestor that shows; `null` for a row with none. */
	readonly parentOf: ReadonlyMap<string, string | null>;
	/** The rows right under each row, and under `null` those with no ancestor showing. */
	readonly childrenOf: ReadonlyMap<string | null, readonly string[]>;
}

/** Every entry in the tree's order: depth first, the root and at each branch point the child that holds the leaf first. */
function ordered(tree: SessionTree, path: ReadonlySet<string>): TreeNode[] {
	const first = (nodes: readonly TreeNode[]) => {
		const at = nodes.findIndex((node) => path.has(node.entry.id));
		return at <= 0 ? nodes : [nodes[at]!, ...nodes.slice(0, at), ...nodes.slice(at + 1)];
	};
	const all: TreeNode[] = [];
	const stack = first(tree.roots).toReversed();
	for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
		all.push(node);
		stack.push(...first(node.children).toReversed());
	}
	return all;
}

/**
 * Whether `filter` shows `node`. An answer that only calls tools shows nowhere, unless it failed, is the leaf or has a
 * label: pi hides a labeled one too, but then its label can't be found or removed.
 */
function passes(node: TreeNode, filter: TreeFilter, leafId: string | null): boolean {
	const { entry } = node;
	if (entry.type === "usage") return false;
	const message = entry.type === "message" ? entry.message : undefined;
	if (message?.role === "assistant" && entry.id !== leafId && node.label === undefined) {
		const text = message.content.some((part) => part.type === "text" && part.text.trim() !== "");
		const ended = message.stopReason === "stop" || message.stopReason === "toolUse";
		if (!text && ended) return false;
	}
	switch (filter) {
		case "user-only":
			return message?.role === "user";
		case "no-tools":
			return !isState(entry) && message?.role !== "toolResult";
		case "labeled-only":
			return node.label !== undefined;
		case "all":
			return true;
		default:
			return !isState(entry);
	}
}

/** The rows of `tree` for the leaf `leafId` as `view` shows them. */
export function treeRows(tree: SessionTree, leafId: string | null, view: TreeView): TreeRows {
	const path = pathTo(tree, leafId);
	const tokens = view.query.toLowerCase().split(/\s+/).filter(Boolean);
	const shown: TreeNode[] = [];
	// Under a folded entry everything is hidden, also what hangs on an entry the filter leaves out.
	const foldOf = new Map<string, string>();
	const hidden = new Map<string, number>();
	for (const node of ordered(tree, path)) {
		const { id } = node.entry;
		const parent = node.parent?.entry.id;
		const fold =
			parent === undefined ? undefined : (foldOf.get(parent) ?? (view.folded.has(parent) ? parent : undefined));
		if (fold !== undefined) foldOf.set(id, fold);
		if (!passes(node, view.filter, leafId)) continue;
		if (tokens.length > 0) {
			const text = searchText(node.entry, tree, node.label);
			if (!tokens.every((token) => text.includes(token))) continue;
		}
		if (fold === undefined) shown.push(node);
		else hidden.set(fold, (hidden.get(fold) ?? 0) + 1);
	}

	const showing = new Set(shown.map((node) => node.entry.id));
	const parentOf = new Map<string, string | null>();
	const childrenOf = new Map<string | null, string[]>([[null, []]]);
	for (const node of shown) {
		let above = node.parent;
		while (above !== undefined && !showing.has(above.entry.id)) above = above.parent;
		const parent = above?.entry.id ?? null;
		parentOf.set(node.entry.id, parent);
		const siblings = childrenOf.get(parent);
		if (siblings === undefined) childrenOf.set(parent, [node.entry.id]);
		else siblings.push(node.entry.id);
	}

	// "You're here" stands on the leaf, or, where the leaf doesn't show (state, a folded branch), on the nearest
	// entry before it that does.
	let here = leafId === null ? undefined : tree.byId.get(leafId);
	while (here !== undefined && !showing.has(here.entry.id)) here = here.parent;
	const hereId = here?.entry.id;

	const places = placesOf(childrenOf);
	const rows = shown.map((node): TreeRow => {
		const { id } = node.entry;
		const parent = parentOf.get(id) ?? null;
		const under = childrenOf.get(id)?.length ?? 0;
		// pi folds a lone root too, which hides the whole session: here a root folds only beside another.
		const starts = (childrenOf.get(parent)?.length ?? 0) > 1;
		const folded = view.folded.has(id);
		return {
			id,
			node,
			words: entryWords(node.entry, tree),
			depth: places.get(id)?.depth ?? 0,
			guides: places.get(id)?.guides ?? [],
			onPath: path.has(id),
			here: id === hereId,
			foldable: folded || (starts && under > 0),
			folded,
			hidden: hidden.get(id) ?? 0,
		};
	});
	return { rows, indexOf: new Map(rows.map((row, at) => [row.id, at])), parentOf, childrenOf };
}

/**
 * How many indentation columns a branch's start may draw; the rows under it draw one more. A session gone back many
 * times nests as deep, and its words must keep their room: where a branch parts again past this, all that hangs on
 * its start leaves out the columns up to there. Counted for the whole branch, never for each row, so a line stands in
 * one column in all the rows that draw it.
 */
const MAX_GUIDES = 10;

/** A branch passing a row by: the column its join stood in, and whether more of its siblings follow. */
interface Passing {
	readonly column: number;
	readonly more: boolean;
}

/** Where a row stands: how deep, and what it draws in its columns. */
type Place = Pick<TreeRow, "depth" | "guides">;

/**
 * Each row's place, by pi's rules for its own drawing: a chain of single children stays at its depth; the children
 * of a branch point stand one deeper, each joined to it, and what hangs under each of them one deeper again; several
 * roots stand at the start unjoined, each with its entries one deeper.
 */
function placesOf(childrenOf: ReadonlyMap<string | null, readonly string[]>): Map<string, Place> {
	const roots = childrenOf.get(null) ?? [];
	const many = roots.length > 1;
	const places = new Map<string, Place>();
	interface Item {
		id: string;
		indent: number;
		branched: boolean;
		last: boolean;
		passing: readonly Passing[];
		root: boolean;
		/** How many of its columns are left out, the outermost ones. */
		out: number;
		/** The first row that leaves out so many. */
		starts: boolean;
	}
	const stack: Item[] = roots
		.map((id, at) => ({
			id,
			indent: many ? 1 : 0,
			branched: many,
			last: at === roots.length - 1,
			passing: [],
			root: many,
			out: 0,
			starts: false,
		}))
		.toReversed();
	for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
		const { id, indent, branched, last, passing, out } = item;
		const depth = many ? Math.max(0, indent - 1) : indent;
		const joined = branched && !item.root;
		const row: Guide[] = Array.from({ length: depth }, () => "none");
		if (joined && depth > 0) row[depth - 1] = last ? "corner" : item.starts ? "start" : "tee";
		// A branch passing by takes its column, also from the row's own join, as in pi's drawing; the outermost wins.
		for (const { column, more } of passing.toReversed()) if (column < depth) row[column] = more ? "rail" : "none";
		const guides: Guide[] = out === 0 ? row : ["outer", ...row.slice(out)];
		places.set(id, { depth, guides });

		const children = childrenOf.get(id) ?? [];
		const branches = children.length > 1;
		const childIndent = branches || (branched && indent > 0) ? indent + 1 : indent;
		const below = joined ? [...passing, { column: Math.max(0, depth - 1), more: !last }] : passing;
		// Columns are left out from under a branch's start on (the start is joined to its siblings), when the branch
		// parts again and the starts of its own branches, one or two columns on, would stand too deep.
		let parts = children;
		if (joined) while (parts.length === 1) parts = childrenOf.get(parts[0]!) ?? [];
		const full = joined && parts.length > 1 && guides.length + (branches ? 1 : 2) > MAX_GUIDES;
		for (let at = children.length - 1; at >= 0; at--) {
			stack.push({
				id: children[at]!,
				indent: childIndent,
				branched: branches,
				last: at === children.length - 1,
				passing: below,
				root: false,
				// All of them, but for the children's own join.
				out: full ? (branches ? depth : depth + 1) : out,
				starts: full && at === 0,
			});
		}
	}
	return places;
}

/**
 * The row to stand on for entry `id`: its own, else its nearest ancestor's that shows, else the first row (a leaf
 * before everything that shows stands at the top). -1 without rows.
 */
export function nearestRow(shown: TreeRows, tree: SessionTree, id: string | null): number {
	for (let node = id === null ? undefined : tree.byId.get(id); node !== undefined; node = node.parent) {
		const at = shown.indexOf.get(node.entry.id);
		if (at !== undefined) return at;
	}
	return shown.rows.length === 0 ? -1 : 0;
}

/**
 * Where pi's "fold or up" and "unfold or down" go from row `at` when there is nothing to fold or unfold: up to the
 * start of the branch segment the row is in (then of the one before), down to the first child of the next branch
 * point, or the last row of a branch that ends.
 */
export function segmentStart(shown: TreeRows, at: number, direction: "up" | "down"): number {
	const { rows, indexOf, parentOf, childrenOf } = shown;
	let id = rows[at]?.id;
	if (id === undefined) return at;
	if (direction === "down") {
		for (;;) {
			const children: readonly string[] = childrenOf.get(id) ?? [];
			if (children.length !== 1) return indexOf.get(children[0] ?? id) ?? at;
			id = children[0]!;
		}
	}
	for (;;) {
		const parent: string | null = parentOf.get(id) ?? null;
		const start = indexOf.get(id) ?? at;
		if (parent === null) return start;
		if ((childrenOf.get(parent)?.length ?? 0) > 1 && start < at) return start;
		id = parent;
	}
}

/** The filter after `filter` in pi's cycle, `by` steps on. */
export function cycleFilter(filter: TreeFilter, by: 1 | -1): TreeFilter {
	const count = TREE_FILTERS.length;
	return TREE_FILTERS[(TREE_FILTERS.indexOf(filter) + by + count) % count]!;
}

/** What pi's filter keys set: `wanted`, or the default one when `wanted` is on already. */
export function toggleFilter(filter: TreeFilter, wanted: TreeFilter): TreeFilter {
	return filter === wanted ? "default" : wanted;
}
