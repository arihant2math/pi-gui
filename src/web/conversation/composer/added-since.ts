// What of a draft was written after it was sent: the start screen's field stays open while its session starts, and only
// what was sent leaves it.

import type { Message } from "./chips.tsx";

/**
 * What was added to `value` since it was sent as `sent`: the words after it, or the whole of it where the sent words
 * themselves were changed.
 */
export function addedSince(sent: Message, value: Message): Message {
	const added = [...value];
	for (const [at, segment] of sent.entries()) {
		const now = added.shift();
		if (typeof segment === "string" && typeof now === "string") {
			// Spaces at the end are not part of what was sent.
			const words = at === sent.length - 1 ? segment.trimEnd() : segment;
			if (!now.startsWith(words)) return value;
			if (now.length > words.length) added.unshift(now.slice(words.length));
		} else if (typeof segment === "string" || typeof now !== "object" || now.id !== segment.id) return value;
	}
	const first = added[0];
	if (typeof first !== "string") return added;
	const words = first.trimStart();
	return words === "" ? added.slice(1) : [words, ...added.slice(1)];
}
