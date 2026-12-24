// What the side chat's commands do. A `SideChat` is made where a session's contexts are (`useSideChat`), and the one
// of a session that shows is reached from its slash commands, which are plain functions typed where no context is.

import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import type { SideMode } from "../../protocol/session.ts";
import { usePanes } from "../panes/panes.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useServer } from "../transport/server.ts";

/** A session's side chat, as commands act on it. */
export interface SideChat {
	/** Show the pane; its composer takes the keys. */
	open(): void;
	/**
	 * Show the pane and ask `question` there (nothing asked when it is empty). The thread starts over first when it is
	 * of another mode, or when `fresh`.
	 */
	ask(mode: SideMode, question: string, fresh?: boolean): Promise<void>;
	/** Empty the thread; the pane's composer takes the keys for the next question. */
	startOver(): Promise<void>;
	/** Start over and close the pane. */
	clear(): Promise<void>;
	/** Hand the thread, or a summary of it, to the main conversation, and close the pane. */
	handOver(instructions: string, summarize: boolean): Promise<void>;
}

const showing = new Map<string, SideChat>();
/** The sessions whose side chat's composer was asked to take the keys, until the pane gave them. */
const focusAsked = new Set<string>();
const listeners = new Set<() => void>();

function subscribe(changed: () => void): () => void {
	listeners.add(changed);
	return () => listeners.delete(changed);
}

function setFocusAsked(session: string, asked: boolean): void {
	if (asked) focusAsked.add(session);
	else focusAsked.delete(session);
	for (const changed of listeners) changed();
}

/** Whether the composer of `session`'s side chat was asked to take the keys. */
export function useFocusAsked(session: string): boolean {
	return useSyncExternalStore(subscribe, () => focusAsked.has(session));
}

/** The pane gave its composer the keys: the request is taken. */
export function takeFocusAsked(session: string): void {
	setFocusAsked(session, false);
}

/** The side chat of `session`, for the commands of the tree it is called in. */
export function useSideChat(session: string): SideChat {
	const server = useServer();
	const panes = usePanes();
	const open = useOpenSessions();
	return useMemo(() => {
		const reset = (mode: SideMode) => server.call("session.sideReset", { session, mode });
		const show = () => {
			setFocusAsked(session, true);
			panes.open("side");
		};
		return {
			open: show,
			ask: async (mode, question, fresh = false) => {
				show();
				const now = open.read(session)?.conversations.get("main")?.session.side.mode;
				if (fresh || now !== mode) await reset(mode);
				if (question !== "") await server.call("session.prompt", { session, conversation: "side", text: question });
			},
			startOver: async () => {
				await reset("contextual");
				// Start over… leaves with the thread, so its question has nothing to give the focus back to.
				setFocusAsked(session, true);
			},
			clear: async () => {
				await reset("contextual");
				panes.close("side");
			},
			handOver: async (instructions, summarize) => {
				await server.call("session.sideHandoff", {
					session,
					instructions: instructions.trim() || undefined,
					summarize,
				});
				panes.close("side");
			},
		};
	}, [server, panes, open, session]);
}

/** Makes `chat` the one the slash commands of `session` act on, while the caller is mounted. */
export function useShownSideChat(session: string, chat: SideChat): void {
	useLayoutEffect(() => {
		showing.set(session, chat);
		return () => {
			if (showing.get(session) === chat) showing.delete(session);
		};
	}, [session, chat]);
}

/** The side chat of a session that shows; `undefined` for one that doesn't. */
export function shownSideChat(session: string): SideChat | undefined {
	return showing.get(session);
}
