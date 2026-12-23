// What the agent's window tools ask of the page, handled for the page's life: opening a pane or a link, and telling
// the person something while they look elsewhere. A notification is the system's where the person allowed those
// (kit/notification.ts), else a notice in the page; nothing while they are looking at the session itself.

import { useEffect } from "react";
import type { SessionEvent } from "../../protocol/session.ts";
import { hrefOf, type Router, useRouter } from "../app/router.ts";
import { showNotification } from "../kit/notification.ts";
import { notify } from "../notices/notices.ts";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";
import { openTab } from "./open-tab.ts";
import { revealPane } from "./reveal.ts";

function tell(router: Router, session: string, { title, body }: Extract<SessionEvent, { type: "notification" }>): void {
	const { route } = router.place();
	const shown = route.screen === "session" && route.session === session;
	if (shown && document.hasFocus()) return;
	const show = () => router.go(hrefOf({ screen: "session", session }));
	if (showNotification({ title, body, tag: session, session, onPress: show })) return;
	const words = body === undefined ? title : messages.titled(title, body);
	notify("info", words, shown ? undefined : { actions: [{ label: messages.showSession, run: show }] });
}

/** Handles the agent's `open` and `notification` events. Mount it once. */
export function GuiHold() {
	const server = useServer();
	const router = useRouter();
	useEffect(
		() =>
			server.on("session.event", (event, session) => {
				if (session === undefined) return;
				if (event.type === "notification") tell(router, session, event);
				else if (event.type !== "open") return;
				else if (event.target.kind === "url") openTab(event.target.url);
				else revealPane(session, event.target.pane, event.target.target);
			}),
		[server, router],
	);
	return null;
}
