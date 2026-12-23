// From Pi Roam's plugins/providers/search.ts (`searchWords`) and model-list.ts (the fuzzy score), kept apart from the
// model list so the composer's `/` list ranks with the same score.
//
// Folding a text into words, and how well a typed word matches a folded text.

/**
 * The words of `text`, folded (decomposed, marks dropped, lowercased, so "elan" finds "Élan" and "fine" finds "ﬁne"):
 * runs of letters and digits.
 */
export function searchWords(text: string): string[] {
	return (
		text
			.normalize("NFKD")
			.replace(/\p{M}/gu, "")
			.toLowerCase()
			.match(/[\p{L}\p{N}]+/gu) ?? []
	);
}

/** Fold accents and treat separators alike: "GPT-5.2" and "GPT 5-2" become "gpt 5 2". */
export function folded(text: string): string {
	return searchWords(text).join(" ");
}

/** A typed word, and the letters it starts with where digits follow them ("opus" of "opus46"). */
export type SearchWord = { readonly text: string; readonly stem?: string };

/**
 * Adapted from packages/tui/src/fuzzy.ts (lower is better; `Infinity`: no match). Start at a literal match when
 * possible: a namespace early in an id can draw letters away from the actual name. Prefer a word start to an embedded
 * match.
 */
export function scoreOf({ text: word, stem }: SearchWord, text: string): number {
	if (word.length > text.length) return Infinity;
	const literal = text.indexOf(word);
	if (literal === -1) {
		// For "opus46", try the whole "opus" as well as a greedy match starting at "op" in "Anthropic".
		const greedy = scoreFrom(word, text, 0);
		if (stem === undefined || greedy === Infinity) return greedy;
		const start = text.indexOf(stem);
		return start > 0 ? Math.min(greedy, scoreFrom(word, text, start)) : greedy;
	}
	let from = literal;
	if (literal > 0 && text[literal - 1] !== " ") {
		const boundary = text.indexOf(` ${word}`, literal);
		if (boundary !== -1) from = boundary + 1;
	}
	// A literal like "3b" should outrank the same characters scattered over "5.3:batch".
	return scoreFrom(word, text, from, text === word ? -100 : -20);
}

function scoreFrom(word: string, text: string, from: number, score = 0): number {
	let previous = -1;
	let consecutive = 0;
	for (const char of word) {
		const at = text.indexOf(char, from);
		if (at === -1) return Infinity;
		if (at === previous + 1) {
			consecutive++;
			score -= consecutive * 5;
		} else {
			consecutive = 0;
			if (previous >= 0) score += (at - previous - 1) * 2;
		}
		if (at === 0 || text[at - 1] === " ") score -= 10;
		score += at * 0.1;
		from = at + char.length;
		previous = from - 1;
	}
	return score;
}
