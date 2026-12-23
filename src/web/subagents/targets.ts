// The Subagent pane's targets: subagents of a session by their conversations' paths, each titled by what it is for.
// The pane grid titles each tab by its target, and its "+" offers the targets not open. A session can have dozens of
// subagents, so the targets are the few `offered` names (those running and the latest) and those open in a pane; the
// list above the composer has them all. The session's own come with its main conversation; a subagent's own with its
// conversation, once a pane showed it.

import { useSyncExternalStore } from "react";
import type { Subagent } from "../../protocol/session.ts";
import { useStored } from "../kit/stored.ts";
import { layoutOf } from "../panes/kept-layouts.ts";
import type { PaneTarget } from "../panes/panes.ts";
import { paneId } from "../panes/session-layout.ts";
import { panesOf } from "../panes/tree.ts";
import { keptLayouts } from "../panes/use-session-layout.ts";
import { type OpenSession, useOpenSessions } from "../stores/open-sessions.ts";
import { offered } from "./agents.ts";
import { agentPath } from "./paths.ts";

/** The subagents the page knows of a session, as targets: those the "+" offers, the newest first, and the rest. */
interface Known {
	readonly offered: readonly PaneTarget[];
	readonly rest: readonly PaneTarget[];
}

/** The last answer per session, kept while the lists it was made from are the same ones: a store's read must be. */
const kept = new Map<string, { lists: readonly (readonly Subagent[])[]; known: Known }>();

const NONE: Known = { offered: [], rest: [] };

function knownOf(session: string, open: OpenSession | undefined): Known {
	if (open === undefined) return NONE;
	const owners = [...open.conversations.values()].filter((state) => state.session.subagents.length > 0);
	if (owners.length === 0) return NONE;
	const lists = owners.map((state) => state.session.subagents);
	const last = kept.get(session);
	if (last !== undefined && last.lists.length === lists.length && last.lists.every((list, at) => list === lists[at]))
		return last.known;
	const all = owners.flatMap((state) =>
		state.session.subagents.map(({ id, description, status, startedAt }) => ({
			target: agentPath(state.conversation, id),
			title: description,
			status,
			startedAt,
		})),
	);
	const first = offered(all);
	const known = { offered: first, rest: all.filter((each) => !first.includes(each)) };
	kept.set(session, { lists, known });
	return known;
}

/** The Subagent pane's targets in `session` (see the file's head). */
export function useAgentTargets(session: string): readonly PaneTarget[] {
	const store = useOpenSessions();
	const known = useSyncExternalStore(store.subscribe, () => knownOf(session, store.read(session)));
	const [layouts] = useStored(keptLayouts);
	const panes = panesOf(layoutOf(layouts, session));
	return [...known.offered, ...known.rest.filter(({ target }) => panes.includes(paneId("subagent", target)))];
}
