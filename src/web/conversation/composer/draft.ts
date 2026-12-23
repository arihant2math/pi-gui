// The draft of each composer, kept on this device across reloads: per session and conversation, and one for the
// start screen. Words and paste chips; attached pictures are the composer's own and go with the page. A draft changes
// with every key and may hold a long paste, so it is stored a moment after the writing, not with each key.

import type { ConversationId } from "../../../protocol/session.ts";
import { type Stored, stored } from "../../kit/stored.ts";
import { isPasteChip, type Message, type PasteChip, toText } from "./chips.tsx";

const NOTHING: Message = [];
const STORE_AFTER_MS = 300;
const drafts = new Map<string, Stored<Message>>();

function parse(raw: unknown): Message | undefined {
	if (!Array.isArray(raw)) return undefined;
	return raw.every((segment) => (typeof segment === "string" && segment !== "") || isPasteChip(segment))
		? raw
		: undefined;
}

function draftAt(key: string): Stored<Message> {
	let draft = drafts.get(key);
	if (draft === undefined) {
		draft = stored(key, NOTHING, parse, STORE_AFTER_MS);
		drafts.set(key, draft);
	}
	return draft;
}

/** The draft of a conversation's composer. */
export function conversationDraft(session: string, conversation: ConversationId): Stored<Message> {
	return draftAt(`pi-gui.draft.${session}.${conversation}`);
}

/** The draft of the start screen's composer. */
export function startDraft(): Stored<Message> {
	return draftAt("pi-gui.draft.start");
}

/** `value` with `front` before it, a blank line between them; `front` alone before nothing written. */
export function withInFront(front: Message, value: Message): Message {
	if (toText(value).trim() === "") return front;
	const joined: (string | PasteChip)[] = [];
	// A value holds no two strings side by side: Elanor's rule.
	for (const segment of [...front, "\n\n", ...value]) {
		const last = joined.at(-1);
		if (typeof segment === "string" && typeof last === "string") joined[joined.length - 1] = last + segment;
		else joined.push(segment);
	}
	return joined;
}
