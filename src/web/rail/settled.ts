// When a session is settled: put away as done for now. The person settles one by hand; one nobody wrote in for a week
// settles by itself. A new message brings either back. The marks are in the sessions' own files and the server reads
// them into the index; the page reads the index by this rule.

import type { SessionSummary } from "../../protocol/methods.ts";

/** How long a session stays active with nothing said in it. */
export const SETTLE_AFTER_MS = 7 * 24 * 3_600_000;

/** Whether a session with this `status` can be settled: one that works or waits for the person is not done. */
export function canSettle(status: SessionSummary["status"]): boolean {
	return status !== "working" && status !== "waiting";
}

/** Whether `session` is settled at `now`. */
export function isSettled(
	session: Pick<SessionSummary, "status" | "settledAt" | "activeAt" | "modifiedAt">,
	now: number,
): boolean {
	if (!canSettle(session.status)) return false;
	return (
		session.settledAt !== undefined || now - Math.max(session.modifiedAt, session.activeAt ?? 0) > SETTLE_AFTER_MS
	);
}
