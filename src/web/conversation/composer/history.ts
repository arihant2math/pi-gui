// The messages the arrow keys recall, as pi's editor keeps them: what the conversation's person sent and what this
// page sent since (slash commands and `!` lines too), oldest first, each once at its latest place, at most 100.

/** How many messages the arrow keys go back through. */
export const HISTORY_LIMIT = 100;

/** The texts to recall: `sent` (the conversation's), then `own` (this page's), oldest first. */
export function recallHistory(sent: readonly string[], own: readonly string[]): string[] {
	const texts = new Set<string>();
	for (const text of [...sent, ...own]) {
		if (text.trim() === "") continue;
		// A text sent again moves to where it was sent last.
		texts.delete(text);
		texts.add(text);
	}
	return [...texts].slice(-HISTORY_LIMIT);
}
