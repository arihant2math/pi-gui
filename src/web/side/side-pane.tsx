// The Side chat pane: a second conversation beside the main one, which reads what the main one knows and never
// interrupts it. Its transcript and composer are the conversation's own; above them one line: what a side chat is for
// while nothing was said, and once something was, the two things done with a thread, Hand over… and Start over….

import { ForumIcon } from "@earendil-works/elanor-icons-react/forum";
import { Button, Text } from "@earendil-works/elanor-react";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { isTouch } from "../conversation/composer/touch.ts";
import { type ConversationState, ConversationView, InColumn } from "../conversation/index.ts";
import { ConfirmPopover } from "../kit/index.ts";
import { definePane, type PaneProps } from "../panes/panes.ts";
import { useConversation, useOpenSession, useOpenSessions } from "../stores/open-sessions.ts";
import { HandOver } from "./hand-over.tsx";
import { messages } from "./messages.ts";
import { type SideChat, takeFocusAsked, useFocusAsked, useSideChat } from "./side-chat.ts";
import "./side-commands.tsx";
import styles from "./side-pane.module.css";

/** The side chat of `session`. */
function SidePane({ session, shown }: PaneProps) {
	const { status } = useOpenSession(session);
	const state = useConversation(session, "side");
	const chat = useSideChat(session);
	const root = useRef<HTMLElement>(null);
	const focusAsked = useFocusAsked(session);
	const ready = state !== undefined;
	const store = useOpenSessions();
	const refused = useSyncExternalStore(store.subscribe, () => store.read(session)?.unavailable.has("side") === true);
	useLayoutEffect(() => {
		if (!focusAsked || !ready) return;
		takeFocusAsked(session);
		root.current?.querySelector<HTMLElement>("[data-message]")?.focus({ preventScroll: true });
	}, [session, focusAsked, ready]);
	// Back from behind another tab its composer takes the keys, as a composer does when it mounts: not on a touch
	// screen, where the focus would raise the keyboard unasked.
	useEffect(() => {
		if (shown && !isTouch())
			root.current?.querySelector<HTMLElement>("[data-message]")?.focus({ preventScroll: true });
	}, [shown]);
	if (state === undefined) {
		// Without its host a session has no side chat, nor where it was refused; a short wait for one draws nothing.
		if (refused || status === "stopped" || status === "failed")
			return <Text className={styles.unavailable}>{messages.notAvailable}</Text>;
		return <output aria-busy="true" aria-label={messages.loading} />;
	}
	return (
		<section aria-label={messages.sideChat} className={styles.pane} data-side-chat="" ref={root}>
			<InColumn>
				<Head chat={chat} session={session} state={state} />
			</InColumn>
			<div className={styles.conversation}>
				<ConversationView conversation="side" placeholder={messages.placeholder} session={session} state={state} />
			</div>
		</section>
	);
}

/**
 * The line above the transcript: see the file's head. A thread that doesn't read the main conversation, or may change
 * no files, says so, and can be started over as the usual kind before anything was said.
 */
function Head({ chat, session, state }: { chat: SideChat; session: string; state: ConversationState }) {
	const waits = useMainAtWork(session);
	const { side, activity, queue } = state.session;
	const said =
		state.entries.length > 0 || state.streaming !== undefined || activity.running || queue.followUp.length > 0;
	const words = said ? messages.modeNote(side.mode) : messages.empty(side.mode);
	return (
		<div className={styles.head}>
			{words === undefined ? null : (
				<Text className={styles.words} data-side-words={said ? "note" : "empty"}>
					{words}
				</Text>
			)}
			{said || side.mode !== "contextual" ? (
				<div className={styles.actions}>
					{said ? <HandOver onHandOver={chat.handOver} waits={waits} /> : null}
					<ConfirmPopover
						act={messages.startOverAct}
						onConfirm={chat.startOver}
						text={messages.startOverText}
						title={messages.startOverTitle}
						trigger={
							<Button data-side-start-over="" density="compact" hierarchy="tertiary">
								{messages.startOver}
							</Button>
						}
					/>
				</div>
			) : null}
		</div>
	);
}

/** Whether the main conversation of `session` is at work: a value that changes with its runs, not with their tokens. */
function useMainAtWork(session: string): boolean {
	const open = useOpenSessions();
	return useSyncExternalStore(
		open.subscribe,
		() => open.read(session)?.conversations.get("main")?.session.activity.running ?? false,
	);
}

definePane({
	kind: "side",
	title: messages.sideChat,
	icon: ForumIcon,
	component: SidePane,
	// The Steps pane draws a run of the transcript here, in the same group of tabs: behind it this one stays.
	keepMounted: true,
});
