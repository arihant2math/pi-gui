// A session in the main area: its pane grid, the conversation first; over it whatever its agent asks the person;
// and what stands in for it while it opens, when it couldn't be opened, or once its host stopped.

import { Button, Notice } from "@earendil-works/elanor-react";
import { useMemo } from "react";
import { ConversationView } from "../conversation/index.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { SessionPanes } from "../panes/session-panes.tsx";
import { Requests } from "../requests/requests.tsx";
import { useConversation, useOpenSession, useOpenSessions } from "../stores/open-sessions.ts";
import { messages } from "./messages.ts";
import styles from "./session-screen.module.css";

/** The session's screen. */
export function SessionScreen({ session }: { session: string }) {
	const open = useOpenSession(session);
	const store = useOpenSessions();
	// The same element while the session shows: a streaming answer redraws the conversation alone, not the grid.
	const conversation = useMemo(() => <MainConversation session={session} />, [session]);
	if (open.status === "failed")
		return (
			<div className={styles.failed} role="alert">
				<p className={styles.words}>{messages.couldntOpen}</p>
				<ErrorLine text={open.error} />
				<Button hierarchy="secondary" onClick={() => store.reopen(session)}>
					{messages.retry}
				</Button>
			</div>
		);
	// A short wait draws nothing; assistive technology is told what is coming.
	if (!open.conversations.has("main")) return <output aria-busy="true" aria-label={messages.loadingSession} />;
	return (
		<div className={styles.session} data-session={session}>
			{open.status === "stopped" && open.error !== undefined ? (
				<Notice.Root className={styles.stopped} semantic="negative">
					<Notice.Icon />
					<Notice.Title>{messages.sessionStopped(open.error)}</Notice.Title>
					<Notice.Actions>
						<Notice.Action onClick={() => store.reopen(session)}>{messages.startAgain}</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
			) : null}
			<SessionPanes conversation={conversation} session={session} />
			<Requests requests={open.requests} session={session} />
		</div>
	);
}

/** The session's main conversation, following its own state. */
function MainConversation({ session }: { session: string }) {
	const state = useConversation(session, "main");
	return state === undefined ? null : <ConversationView conversation="main" session={session} state={state} />;
}
