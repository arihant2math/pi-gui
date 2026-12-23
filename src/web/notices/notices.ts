// The notices the page shows at its bottom edge: what an agent's `notify` said and commands that failed. A plain
// store, so anything on the page can add one; the column (notice-column.tsx) draws the newest three.

import { useSyncExternalStore } from "react";

/** One notice: its words and how it reads. */
export interface NoticeItem {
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
export function notify(level: NoticeItem["level"], text: string): void {
	set([...shown, { id: next++, level, text }].slice(-NOTICES_SHOWN));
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
