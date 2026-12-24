// A session in the main area: its pane grid, the conversation first; over it whatever its agent asks the person;
// and what stands in for it while it opens, when it couldn't be opened, or once its host stopped. The session is a
// command scope of its own: pi's built-in commands are handled in it, so they run from any of its panes and from
// nothing that lies over it.

import { Button, Notice } from "@earendil-works/elanor-react";
import { useMemo } from "react";
import { SessionBuiltins } from "../builtin/builtins.tsx";
import { onFieldKey } from "../builtin/field-keys.ts";
import { ExtensionKeys } from "../commands/extension-keys.ts";
import { ScopeContext, useScope } from "../commands/scope.ts";
import { ConversationView } from "../conversation/index.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { SessionPanes } from "../panes/session-panes.tsx";
import { Requests } from "../requests/requests.tsx";
import { useConversation, useOpenSession, useOpenSessions } from "../stores/open-sessions.ts";
import { useSessionIndex } from "../stores/session-index.ts";
import { messages } from "./messages.ts";
import styles from "./session-screen.module.css";
import { useStartupNotice } from "./startup-notice.ts";

/** The session's screen. */
export function SessionScreen({ session }: { session: string }) {
	const open = useOpenSession(session);
	const store = useOpenSessions();
	const { scope, ref } = useScope();
	useStartupNotice(session);
	// The same element while the session shows: a streaming answer redraws the conversation alone, not the grid.
	const conversation = useMemo(
		() => (
			<>
				{/* Drawn in the grid, where a session's layout is reached from, but handled in the session's own scope. */}
				<ScopeContext value={scope}>
					<SessionBuiltins session={session} />
					<ExtensionKeys session={session} />
				</ScopeContext>
				{/* Keys bubble here from the message field: pi's editor keys are taken on their way (field-keys.ts). */}
				{/* biome-ignore lint/a11y/noStaticElementInteractions: see above; the field inside is the control. */}
				<div className={styles.conversation} onKeyDown={(event) => onFieldKey(event, session)}>
					<MainConversation session={session} />
				</div>
			</>
		),
		[session, scope],
	);
	if (open.status === "failed")
		return (
			<div className={styles.failed}>
				<ErrorLine text={messages.couldntOpen(open.error)} />
				<Button hierarchy="secondary" onClick={() => store.reopen(session)}>
					{messages.retry}
				</Button>
			</div>
		);
	// A short wait draws nothing; assistive technology is told what is coming.
	if (!open.conversations.has("main")) return <output aria-busy="true" aria-label={messages.loadingSession} />;
	return (
		<ScopeContext value={scope}>
			<div className={styles.session} data-session={session} ref={ref}>
				{open.status === "stopped" ? <Stopped error={open.error} session={session} /> : null}
				<SessionPanes conversation={conversation} session={session} />
				<Requests requests={open.requests} session={session} />
			</div>
		</ScopeContext>
	);
}

/**
 * Says that the session's host is gone and offers to start it again: it fell over (`error`), or was closed on purpose,
 * as from another window. A closed one that the list no longer has was deleted, or never had a file: nothing to start.
 */
function Stopped({ session, error }: { session: string; error: string | undefined }) {
	const store = useOpenSessions();
	const index = useSessionIndex();
	const startAgain = (
		<Notice.Actions>
			<Notice.Action onClick={() => store.reopen(session)}>{messages.startAgain}</Notice.Action>
		</Notice.Actions>
	);
	if (error !== undefined)
		return (
			<Notice.Root className={styles.stopped} semantic="negative">
				<Notice.Icon />
				<Notice.Trigger>{messages.sessionStopped}</Notice.Trigger>
				{startAgain}
				<Notice.Detail>{error}</Notice.Detail>
			</Notice.Root>
		);
	const gone = index.kind === "ready" && !index.sessions.some((each) => each.id === session);
	return (
		<Notice.Root className={styles.stopped} semantic="information">
			<Notice.Icon />
			<Notice.Title>{gone ? messages.sessionGone : messages.sessionClosed}</Notice.Title>
			{gone ? null : startAgain}
		</Notice.Root>
	);
}

/** The session's main conversation, following its own state. */
function MainConversation({ session }: { session: string }) {
	const state = useConversation(session, "main");
	return state === undefined ? null : <ConversationView conversation="main" session={session} state={state} />;
}
