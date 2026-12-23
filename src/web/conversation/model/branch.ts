// The current branch of a session's tree: the entries from the root to the leaf.

import type { SessionEntry } from "../../../protocol/session.ts";

const kept = new WeakMap<readonly SessionEntry[], { leafId: string | null; branch: readonly SessionEntry[] }>();

/**
 * The entries from the root to `leafId`, in order; none without a leaf. The same array while `entries` and the leaf
 * stay, which they do while an answer is written.
 */
export function branchOf(entries: readonly SessionEntry[], leafId: string | null): readonly SessionEntry[] {
	const before = kept.get(entries);
	if (before?.leafId === leafId) return before.branch;
	const byId = new Map(entries.map((entry) => [entry.id, entry]));
	const branch: SessionEntry[] = [];
	// A tree has no cycles; the set keeps a damaged file from looping.
	const seen = new Set<string>();
	for (let id = leafId; id !== null && !seen.has(id); ) {
		const entry = byId.get(id);
		if (entry === undefined) break;
		seen.add(id);
		branch.push(entry);
		id = entry.parentId;
	}
	branch.reverse();
	kept.set(entries, { leafId, branch });
	return branch;
}
