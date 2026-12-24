// What the page does about a session that wants the person while they look elsewhere (pi's terminal reports
// "blocked" and "done" to its terminal; a page has its tab and the system's notifications). A session that starts
// waiting for an answer, or ends its run, while the window is out of sight shows a system notification where the
// person allowed them, and the tab's title carries a mark: while any session waits, and after a run ended out of
// sight until the person is back. A run that ends pings (kit/ping.ts), unless the app's notification sounded for it.
// The first time a run ended that way and notifications were never asked about, the person is offered them on return,
// which is the one place the page brings them up by itself.

import { useEffect, useState } from "react";
import type { SessionSummary } from "../../protocol/methods.ts";
import { notificationPermission, showNotification } from "../kit/notification.ts";
import { ping } from "../kit/ping.ts";
import { stored } from "../kit/stored.ts";
import { notify } from "../notices/notices.ts";
import { useSessionIndexStore } from "../stores/session-index.ts";
import { hasHost } from "./host-bridge.ts";
import { messages } from "./messages.ts";
import { hrefOf, useRouter } from "./router.ts";

/** Whether the person was offered notifications on this device: once is enough. */
const offered = stored("pi-gui.notifications-offered", false, (raw) => (typeof raw === "boolean" ? raw : undefined));

/** Whether the person isn't looking at the page: its tab is hidden, or its window isn't the one in use. */
function away(): boolean {
	return document.visibilityState === "hidden" || !document.hasFocus();
}

/** What a session's move from one status to the next asks of the person, if anything. */
export function attentionOf(
	before: SessionSummary["status"],
	after: SessionSummary["status"],
): "waiting" | "finished" | "failed" | undefined {
	if (after === before) return undefined;
	if (after === "waiting") return "waiting";
	if (before !== "working") return undefined;
	return after === "failed" ? "failed" : after === "idle" ? "finished" : undefined;
}

/**
 * Follows the sessions for the page's life, notifying as the file's head says; answers whether the tab's title
 * carries its mark now. `allow` turns notifications on, from the offer's press. Mount it once.
 */
export function useAttention(allow: () => Promise<void>): boolean {
	const store = useSessionIndexStore();
	const router = useRouter();
	const [waiting, setWaiting] = useState(false);
	// A run ended while the person was away, and they haven't been back since.
	const [missed, setMissed] = useState(false);
	useEffect(() => {
		const statuses = new Map<string, SessionSummary["status"]>();
		const follow = () => {
			const index = store.read();
			if (index.kind !== "ready") return;
			for (const session of index.sessions) {
				const before = statuses.get(session.id);
				statuses.set(session.id, session.status);
				const what = attentionOf(before, session.status);
				if (what === undefined) continue;
				const ended = what !== "waiting";
				let notified = false;
				if (away()) {
					if (ended) setMissed(true);
					const name = (session.name ?? session.firstMessage ?? messages.newSession).replace(/\s+/g, " ").trim();
					notified = showNotification({
						title: name,
						body: messages.attention[what],
						tag: session.id,
						session: session.id,
						onPress: () => router.go(hrefOf({ screen: "session", session: session.id })),
					});
				}
				// The app's notifications make their own sound.
				if (ended && !(notified && hasHost)) ping();
			}
			setWaiting(index.sessions.some((session) => session.status === "waiting"));
		};
		follow();
		return store.subscribe(follow);
	}, [store, router]);
	useEffect(() => {
		if (!missed) return;
		const back = () => {
			if (away()) return;
			setMissed(false);
			if (notificationPermission() !== "default" || offered.read()) return;
			offered.write(true);
			notify("info", messages.finishedAway, { actions: [{ label: messages.notifyMe, run: allow }] });
		};
		document.addEventListener("visibilitychange", back);
		window.addEventListener("focus", back);
		return () => {
			document.removeEventListener("visibilitychange", back);
			window.removeEventListener("focus", back);
		};
	}, [missed, allow]);
	return waiting || missed;
}
