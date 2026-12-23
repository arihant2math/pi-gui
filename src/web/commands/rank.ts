// From Pi Roam (apps/roam/plugins/mentions/rank.ts): the folding and the word split are written here, and only the
// label's rank is kept.
//
// How the command menu ranks a label against what is typed: exact 100, a prefix 80, every query word starting a
// label word 60 (only for a query with a letter or digit), a substring 50, its characters in order 1 to 20, else 0.
// Case and accents are folded first; a query holding a `/` (a path) matches only labels holding one. Pure.

/** How well `label` matches `query`, from 0 (no match: leave it out) to 100 (the same); an empty query: 1. */
export function rankLabel(query: string, label: string): number {
	const wanted = fold(query.trim());
	return wanted === "" ? 1 : rank(wanted, fold(label));
}

/** `text` without case and accents. */
function fold(text: string): string {
	return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function wordsOf(text: string): string[] {
	return text.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
}

function rank(wanted: string, own: string): number {
	// A query naming a path (it holds a `/`) matches only labels that are paths.
	if (wanted.includes("/") && !own.includes("/")) return 0;
	if (own === wanted) return 100;
	if (own.startsWith(wanted)) return 80;
	if (WORDY.test(wanted) && startsWords(wordsOf(wanted), wordsOf(own))) return 60;
	if (own.includes(wanted)) return 50;
	return inOrder(wanted, own);
}

/** A letter or a digit: a query with one has words. */
const WORDY = /[\p{L}\p{N}]/u;

function startsWords(query: readonly string[], label: readonly string[]): boolean {
	return query.every((word) => label.some((each) => each.startsWith(word)));
}

/** 1 to 20 when `wanted`'s characters are in `own` in order (20: side by side), else 0. */
function inOrder(wanted: string, own: string): number {
	let first = -1;
	let end = 0;
	for (const char of wanted) {
		const at = own.indexOf(char, end);
		if (at === -1) return 0;
		if (first === -1) first = at;
		end = at + char.length;
	}
	// Both in code units: `wanted` side by side spans exactly its own length (20).
	return Math.max(1, Math.round((20 * wanted.length) / (end - first)));
}
