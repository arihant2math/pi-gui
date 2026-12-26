// From Pi Roam (plugins/vcs/anchors.ts), for comments without replies.
//
// Where a file's comments show in its diff (`placeComments`): a comment is found by its last line on its side, at its
// number when that line's text is still the comment's, else wherever the comment's lines stand together on that side;
// a comment found nowhere is outdated (its lines changed or left the range), listed apart rather than lost.

import type { ReviewComment } from "../../protocol/changes.ts";
import type { DiffRow } from "./patch.ts";

/** Where a file's comments show: after which row (by index), and the ones found nowhere. */
export type Placed<C> = {
	readonly at: ReadonlyMap<number, readonly C[]>;
	readonly outdated: readonly C[];
};

/** Where `comments` (a file's) show among `rows` (see the file's head). */
export function placeComments<C extends ReviewComment>(rows: readonly DiffRow[], comments: readonly C[]): Placed<C> {
	const at = new Map<number, C[]>();
	const outdated: C[] = [];
	for (const comment of comments) {
		const row = rowOf(rows, comment);
		if (row === undefined) {
			outdated.push(comment);
			continue;
		}
		const list = at.get(row) ?? [];
		list.push(comment);
		at.set(row, list);
	}
	return { at, outdated };
}

/** The row a comment's last line is at, by number first, then by its lines' text; none when it is gone. */
function rowOf(rows: readonly DiffRow[], { side, endLine, quote }: ReviewComment): number | undefined {
	const last = quote.at(-1);
	for (let index = 0; index < rows.length; index++) {
		const row = rows[index]!;
		if (row.kind === "line" && row[side] === endLine && (last === undefined || row.text === last)) return index;
	}
	if (last === undefined) return undefined;
	// The side's rows in order, to find the quote's lines standing together.
	const onSide: number[] = [];
	for (let index = 0; index < rows.length; index++) {
		const row = rows[index]!;
		if (row.kind === "line" && row[side] !== undefined) onSide.push(index);
	}
	for (let start = 0; start + quote.length <= onSide.length; start++) {
		let same = true;
		for (let offset = 0; offset < quote.length && same; offset++) {
			const row = rows[onSide[start + offset]!]!;
			same = row.kind === "line" && row.text === quote[offset];
		}
		if (same) return onSide[start + quote.length - 1];
	}
	return undefined;
}
