// The notices the page shows at its bottom edge: what an agent's `notify` said, commands that failed, and what a
// command did that leaves something to pick up (a file's path, a link). A plain store, so anything on the page can
// add one; the column (notice-column.tsx) draws the newest three.

import { useSyncExternalStore } from "react";

/** Something a notice offers to do about what it says: run an act, or open an address in a new tab. */
export type NoticeAction =
	| {
			label: string;
			run(): unknown;
			/** Its label once the act is done: "Copied". */
			done?: string;
	  }
	| { label: string; href: string };

/** What a notice may hold besides its words. */
export interface NoticeMore {
	/** More about it, shown when its words are pressed. */
	detail?: string;
	/** One or two things to do about it. */
	actions?: readonly NoticeAction[];
}

/** One notice: its words and how it reads. */
export interface NoticeItem extends NoticeMore {
	id: number;
	level: "info" | "warning" | "error";
	text: string;
}

/** How many notices show at once: the newest. */
export const NOTICES_SHOWN = 3;

let shown: NoticeItem[] = [];
let next = 1;
const listeners = new Set<() => void>();

function set(items: NoticeItem[]): void {
	shown = items;
	for (const changed of listeners) changed();
}

/** Show a notice. It leaves on its own after a while, or when closed. */
export function notify(level: NoticeItem["level"], text: string, more?: NoticeMore): void {
	set([...shown, { ...more, id: next++, level, text }].slice(-NOTICES_SHOWN));
}

/** Take a notice away. */
export function dismissNotice(id: number): void {
	set(shown.filter((item) => item.id !== id));
}

/** The notices showing now, oldest first. */
export function useNotices(): NoticeItem[] {
	return useSyncExternalStore(
		(changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		() => shown,
	);
}

/** The words of something thrown, for a person. */
export function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * What failed, once, then why. The server's refusals say what failed themselves ("Couldn't open the session. …"); a
 * session's host and a lost connection give the reason alone, and `what` goes before it.
 */
export function failure(what: string, why: string): string {
	return why.startsWith("Couldn't ") ? why : `${what} ${why}`;
}

/** The reason alone, for a line that names the command that failed: `why` without the server's "Couldn't …" sentence. */
export function reason(why: string): string {
	return why.replace(/^Couldn't [^.]*\. /, "");
}
