// Which sessions finished work the person hasn't looked at: a session that stops working while another screen shows
// becomes unread, and showing it reads it. Kept on this device, so a reload keeps the marks.

import { stored } from "../kit/stored.ts";
import type { SessionIndex } from "./session-index.ts";

/** The unread sessions' ids. */
export const unread = stored<string[]>("pi-gui.unread", [], (raw) =>
	Array.isArray(raw) && raw.every((id) => typeof id === "string") ? raw : undefined,
);

/**
 * The unread ids after the session list moved from `before` to `after`: plus each session that was working and no
 * longer is, unless it is the one showing; less the one showing and those that are gone.
 */
export function nextUnread(
	now: readonly string[],
	before: SessionIndex,
	after: SessionIndex,
	shown: string | undefined,
): readonly string[] {
	if (after.kind !== "ready") return now;
	const was = new Set(
		before.kind === "ready" ? before.sessions.filter((each) => each.status === "working").map((each) => each.id) : [],
	);
	const ids = new Set(after.sessions.map((session) => session.id));
	const next = now.filter((id) => id !== shown && ids.has(id));
	for (const session of after.sessions)
		if (was.has(session.id) && session.status !== "working" && session.id !== shown && !next.includes(session.id))
			next.push(session.id);
	return next.length === now.length && next.every((id, at) => id === now[at]) ? now : next;
}

/**
 * Keeps the session `shown` read until the answer is called: another window shares the marks but doesn't know what this
 * one shows, so it marks the session when it hears of the run's end after this one.
 */
export function keepRead(shown: string): () => void {
	return unread.subscribe(() => {
		const now = unread.read();
		if (now.includes(shown)) unread.write(now.filter((id) => id !== shown));
	});
}
