// What the page has seen of each session's subagents: where each one's conversation is and how it is called, by its
// id and by the tool call that ran it last. A tool's card is given a call and nothing of its conversation's state, so
// the views that hold a conversation's subagents (the summary, a subagent's pane) note them here, and the cards read
// them: a `send_message` names its subagent as the list does, a call whose details say no id yet (a script's, one
// running as the page loaded) still opens its subagent. What is noted stays: an id means one subagent for good.

import { useLayoutEffect, useSyncExternalStore } from "react";
import type { ConversationId, Subagent } from "../../protocol/session.ts";
import { agentPath } from "./paths.ts";

/** A subagent as the cards know it. */
export interface KnownAgent {
	/** Its conversation's path, the Subagent pane's target. */
	readonly path: string;
	readonly type: string;
	readonly description: string;
}

const agents = new Map<string, KnownAgent>();
const calls = new Map<string, KnownAgent>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Notes the subagents conversation `owner` of `session` lists. */
function noteAgents(session: string, owner: ConversationId, listed: readonly Subagent[]): void {
	let changed = false;
	for (const { id, type, description, toolCallId } of listed) {
		const key = `${session} ${id}`;
		let known = agents.get(key);
		if (known === undefined) {
			known = { path: agentPath(owner, id), type, description };
			agents.set(key, known);
			changed = true;
		}
		if (toolCallId !== undefined && calls.get(`${session} ${toolCallId}`) !== known) {
			calls.set(`${session} ${toolCallId}`, known);
			changed = true;
		}
	}
	if (changed) for (const listener of listeners) listener();
}

/** Notes the subagents `owner` lists while the caller shows them, before the page paints. */
export function useNoteAgents(session: string, owner: ConversationId, listed: readonly Subagent[]): void {
	useLayoutEffect(() => noteAgents(session, owner, listed), [session, owner, listed]);
}

/** The subagent `id` of `session`, or the one tool call `call` ran, if the page has seen it. */
export function knownAgent(session: string, id: string | undefined, call?: string): KnownAgent | undefined {
	return (
		(id === undefined ? undefined : agents.get(`${session} ${id}`)) ??
		(call === undefined ? undefined : calls.get(`${session} ${call}`))
	);
}

/** `knownAgent`, followed: a subagent noted later shows then. */
export function useKnownAgent(session: string, id: string | undefined, call: string): KnownAgent | undefined {
	return useSyncExternalStore(subscribe, () => knownAgent(session, id, call));
}
