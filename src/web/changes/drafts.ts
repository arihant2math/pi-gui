// The comments a person wrote on a session's changes and has not sent yet: their drafts, kept on this device across
// reloads as the composer's draft is, per session. Each is anchored to lines of one side of a file with the lines'
// text, so it is found again in another range or after an edit (`anchors.ts`). Send hands them to the agent as one
// message and they are gone from here: the transcript shows them from then on.

import type { ReviewComment } from "../../protocol/changes.ts";
import { type Stored, stored, useStored } from "../kit/stored.ts";

/** A comment not sent yet: where it is and what it says, the repository it is in, and an id of its own. */
export interface Draft extends ReviewComment {
	readonly id: string;
	readonly root: string;
}

/** The most lines a comment quotes: its anchor's text, which finds it again. */
export const QUOTE_LINES_MAX = 50;

/** The most characters a comment says. */
export const COMMENT_MAX = 8000;

const NONE: readonly Draft[] = [];
const kept = new Map<string, Stored<readonly Draft[]>>();

function isDraft(raw: unknown): raw is Draft {
	if (typeof raw !== "object" || raw === null) return false;
	const { id, root, path, side, line, endLine, quote, body } = raw as Record<string, unknown>;
	return (
		[id, root, path, body].every((text) => typeof text === "string") &&
		(side === "old" || side === "new") &&
		Number.isInteger(line) &&
		Number.isInteger(endLine) &&
		Array.isArray(quote) &&
		quote.every((text) => typeof text === "string")
	);
}

/** The drafts of `session`, oldest first. */
function draftsOf(session: string): Stored<readonly Draft[]> {
	let drafts = kept.get(session);
	if (drafts === undefined) {
		drafts = stored(`pi-gui.review.${session}`, NONE, (raw) =>
			Array.isArray(raw) && raw.every(isDraft) ? raw : undefined,
		);
		kept.set(session, drafts);
	}
	return drafts;
}

/** The drafts of `session`, oldest first, following every change of them. */
export function useDrafts(session: string): readonly Draft[] {
	return useStored(draftsOf(session))[0];
}

/** Keeps a new draft of `session`. */
export function addDraft(session: string, draft: Omit<Draft, "id">): void {
	const drafts = draftsOf(session);
	drafts.write([...drafts.read(), { ...draft, id: crypto.randomUUID() }]);
}

/** Changes what the draft `id` of `session` says. */
export function editDraft(session: string, id: string, body: string): void {
	const drafts = draftsOf(session);
	drafts.write(drafts.read().map((draft) => (draft.id === id ? { ...draft, body } : draft)));
}

/** Drops the drafts `ids` of `session`: removed by the person, or sent. */
export function dropDrafts(session: string, ids: readonly string[]): void {
	const drafts = draftsOf(session);
	drafts.write(drafts.read().filter((draft) => !ids.includes(draft.id)));
}
