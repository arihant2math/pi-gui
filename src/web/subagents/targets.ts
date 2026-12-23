// The Subagent pane's targets: every subagent the page knows of a session, by its conversation's path, titled by what
// it is for. The session's own come with its main conversation; a subagent's own with its conversation, once a pane
// showed it. The pane grid titles each tab by its target, and its "+" offers those not open.

import { useSyncExternalStore } from "react";
import type { Subagent } from "../../protocol/session.ts";
import type { PaneTarget } from "../panes/panes.ts";
import { type OpenSession, useOpenSessions } from "../stores/open-sessions.ts";
import { agentPath } from "./paths.ts";

/** The last answer per session, kept while the lists it was made from are the same ones: a store's read must be. */
const kept = new Map<string, { lists: readonly (readonly Subagent[])[]; targets: readonly PaneTarget[] }>();

const NONE: readonly PaneTarget[] = [];

function targetsOf(session: string, open: OpenSession | undefined): readonly PaneTarget[] {
	if (open === undefined) return NONE;
	const owners = [...open.conversations.values()].filter((state) => state.session.subagents.length > 0);
	if (owners.length === 0) return NONE;
	const lists = owners.map((state) => state.session.subagents);
	const last = kept.get(session);
	if (last !== undefined && last.lists.length === lists.length && last.lists.every((list, at) => list === lists[at]))
		return last.targets;
	const targets = owners.flatMap((state) =>
		state.session.subagents.map(({ id, description }) => ({
			target: agentPath(state.conversation, id),
			title: description,
		})),
	);
	kept.set(session, { lists, targets });
	return targets;
}

/** The subagents of `session` the page knows, as the Subagent pane's targets. */
export function useAgentTargets(session: string): readonly PaneTarget[] {
	const store = useOpenSessions();
	return useSyncExternalStore(store.subscribe, () => targetsOf(session, store.read(session)));
}
