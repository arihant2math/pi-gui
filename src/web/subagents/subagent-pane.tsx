// The Subagent pane: one subagent's conversation beside the session's, read only: its transcript as the main one
// draws its own, with no composer (a subagent takes messages from the agent that started it, through `send_message`).
// Its target is the subagent's path (`paths.ts`); its tab is titled by what the subagent is for (`targets.ts`). Under
// the transcript: Stop while the subagent runs, and why it failed where the transcript doesn't end saying so. While
// its conversation is on its way the shape of one; where it can't be had, words that say so and Retry.

import { SmartToyIcon } from "@earendil-works/elanor-icons-react/smart-toy";
import { StopIcon } from "@earendil-works/elanor-icons-react/stop";
import { Button } from "@earendil-works/elanor-react";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Subagent } from "../../protocol/session.ts";
import {
	type ComposerHandle,
	ConversationFailed,
	ConversationLoading,
	type ConversationPlace,
	ConversationPlaceContext,
	type ConversationState,
	InColumn,
	PictureViewer,
	Transcript,
} from "../conversation/index.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { errorText } from "../notices/notices.ts";
import { definePane, type PaneProps } from "../panes/panes.ts";
import { useConversation, useOpenSession, useOpenSessions } from "../stores/open-sessions.ts";
import { useServer } from "../transport/server.ts";
import { useNoteAgents } from "./known-agents.ts";
import { messages } from "./messages.ts";
import { conversationOf, ownerOf } from "./paths.ts";
import styles from "./subagent-pane.module.css";
import { useAgentTargets } from "./targets.ts";

const NO_AGENTS: readonly Subagent[] = [];
const NOTHING_HELD: readonly never[] = [];
const noHeld = () => undefined;

/** The conversation of the subagent at `target`. */
function SubagentPane({ session, target }: PaneProps) {
	// A pane without a subagent is a layout kept from another time: nothing to show.
	if (target === undefined) return <ConversationFailed text={messages.unavailable} />;
	// Another subagent is another view: its list and what it follows start anew.
	return <AgentConversation key={target} path={target} session={session} />;
}

function AgentConversation({ session, path }: { readonly session: string; readonly path: string }) {
	const conversation = conversationOf(path);
	const store = useOpenSessions();
	const { status } = useOpenSession(session);
	const state = useConversation(session, conversation);
	const refused = useSyncExternalStore(
		store.subscribe,
		() => store.read(session)?.unavailable.has(conversation) === true,
	);
	// The subagent as the conversation that started it lists it: how its run stands is there.
	const owner = ownerOf(path);
	const agent = useConversation(session, owner.conversation)?.session.subagents.find((each) => each.id === owner.id);
	useNoteAgents(session, conversation, state?.session.subagents ?? NO_AGENTS);
	if (state !== undefined) return <Ready agent={agent} path={path} session={session} state={state} />;
	if (refused) {
		return <ConversationFailed onRetry={() => store.load(session, conversation)} text={messages.unavailable} />;
	}
	// A session whose host is gone answers for no conversation it doesn't hold already.
	if (status === "stopped" || status === "failed") return <ConversationFailed text={messages.unavailable} />;
	return <ConversationLoading />;
}

/** The transcript of `state`, and under it what the subagent's run asks for. */
function Ready(props: {
	readonly session: string;
	readonly path: string;
	readonly state: ConversationState;
	readonly agent: Subagent | undefined;
}) {
	const { session, path, state, agent } = props;
	const { conversation, cwd } = state;
	// What a conversation's rows ask of their place; with no composer, nothing is held and nothing takes a text.
	const composer = useRef<ComposerHandle>(null);
	const emptyEscape = useRef<(() => void) | null>(null);
	const place = useMemo<ConversationPlace>(
		() => ({ session, conversation, cwd, composer, takeHeld: noHeld, emptyEscape }),
		[session, conversation, cwd],
	);
	return (
		<ConversationPlaceContext value={place}>
			<PictureViewer>
				<section
					aria-label={messages.conversationOf(agent?.description ?? messages.subagent)}
					className={styles.pane}
					data-subagent-pane={path}
					data-subagent-status={agent?.status}
				>
					<Transcript held={NOTHING_HELD} ownCommand={undefined} state={state} />
					<InColumn>
						<div className={styles.foot}>
							{agent?.status === "running" ? <Stop path={path} session={session} /> : null}
							{agent?.status === "failed" && !endsFailed(state) ? (
								<p className={styles.failed} data-subagent-failed="">
									{agent.error ?? messages.failedUnsaid}
								</p>
							) : null}
						</div>
					</InColumn>
				</section>
			</PictureViewer>
		</ConversationPlaceContext>
	);
}

/** Whether the transcript ends in its own notice of an answer that failed or was stopped. */
function endsFailed(state: ConversationState): boolean {
	const last = state.entries.findLast((entry) => entry.type === "message");
	const message = last?.type === "message" ? last.message : undefined;
	return message?.role === "assistant" && (message.stopReason === "error" || message.stopReason === "aborted");
}

/** Stops the running subagent at `path`; a refusal shows under the button. */
function Stop({ session, path }: { readonly session: string; readonly path: string }) {
	const server = useServer();
	const [pending, setPending] = useState(false);
	const [failure, setFailure] = useState<string>();
	const stop = () => {
		setPending(true);
		setFailure(undefined);
		server
			.call("session.stopSubagent", { session, agent: path })
			.catch((error: unknown) => setFailure(messages.couldntStop(errorText(error))))
			.finally(() => setPending(false));
	};
	return (
		<>
			<Button
				className={styles.stop}
				data-subagent-stop=""
				density="compact"
				hierarchy="secondary"
				iconStart={<StopIcon />}
				onClick={stop}
				pending={pending}
			>
				{messages.stop}
			</Button>
			<ErrorLine text={failure} />
		</>
	);
}

definePane({
	kind: "subagent",
	title: messages.subagent,
	icon: SmartToyIcon,
	component: SubagentPane,
	// The Steps pane draws a run of the transcript here, in the same group of tabs: behind it this one stays.
	keepMounted: true,
	useTargets: useAgentTargets,
});
