// Settling a session, put away as done for now, and bringing it back: an entry in the session's own file, as pi keeps
// a session's name there. Every page and device reads the same, a deleted session leaves nothing behind, and pi itself
// passes the entry over. A message written after it brings the session back by itself; the index reads that off the
// file's order (server/session-file.ts), so nothing is written for it.

import type { SessionManager } from "@earendil-works/pi-coding-agent";

/** The custom entry's type. Its data is a `SettledMark`. */
export const SETTLED = "pi-gui.settled";

/** When the person settled the session, or when they brought it back. */
export type SettledMark = { settledAt: number } | { activeAt: number };

/** Whether `data`, read from a file, is a mark. */
export function isSettledMark(data: unknown): data is SettledMark {
	if (typeof data !== "object" || data === null) return false;
	const { settledAt, activeAt } = data as Record<string, unknown>;
	return typeof settledAt === "number" || typeof activeAt === "number";
}

/** Settle the session of `manager` or bring it back, as of `at`. */
export function appendSettled(manager: SessionManager, settled: boolean, at = Date.now()): void {
	manager.appendCustomEntry(SETTLED, (settled ? { settledAt: at } : { activeAt: at }) satisfies SettledMark);
}
