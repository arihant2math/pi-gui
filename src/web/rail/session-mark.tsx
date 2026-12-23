// From Pi Roam (apps/roam/plugins/sessions/session-mark.tsx): a mark for a session that waits for the person is
// added, and a failed mark has no reason to show (the session's index says none).
//
// A status mark: a session row's status drawn as a dot. Idle is an empty slot of the same width, so names line up.
// Nothing in it is interactive, so a row may be one link with the mark inside.
// A stand-in until the design's status mark: Elanor has no status dot, so the dots are drawn here with its tokens.

import { messages } from "./messages.ts";
import type { RailMark } from "./rail-model.ts";
import styles from "./session-mark.module.css";

/** The mark of `status` (see the file's head). */
export function SessionMark({ status }: { status: RailMark }) {
	switch (status) {
		case "idle":
			return <span aria-hidden className={styles.slot} data-session-mark={status} />;
		case "unread":
			return (
				<span aria-label={messages.markUnread} className={styles.slot} data-session-mark={status} role="img">
					<span className={`${styles.dot} ${styles.unread}`} />
				</span>
			);
		case "waiting":
			return (
				<span aria-label={messages.markWaiting} className={styles.slot} data-session-mark={status} role="img">
					<span className={`${styles.dot} ${styles.waiting}`} />
				</span>
			);
		case "working":
			return (
				<span aria-label={messages.markWorking} className={styles.slot} data-session-mark={status} role="img">
					<span className={styles.working}>
						<span className={styles.pulse} />
						<span className={styles.pulse} />
						<span className={styles.pulse} />
					</span>
				</span>
			);
		case "failed":
			return (
				<span aria-label={messages.markFailed} className={styles.slot} data-session-mark={status} role="img">
					<span className={`${styles.dot} ${styles.failed}`} />
				</span>
			);
	}
}
