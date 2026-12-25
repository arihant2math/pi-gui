// The sessions the page has open: for each, its conversations' states (built from a snapshot, moved on by events),
// the requests its agent waits on, and whether its host is up. `sessions.open` starts following a session;
// `session.event` pushes move it on. A conversation's state is the conversation area's own: this store only keeps it.
//
// The server follows a session for the page before it answers with the snapshot, so events may come first: those of
// a conversation whose snapshot is on its way are kept and applied after it. A session opened again starts over from
// its main conversation: its host may be another, which numbers every conversation's events anew.

import { createContext, use, useEffect, useSyncExternalStore } from "react";
import type { ConversationId, SessionEvent, SessionSnapshot, UiRequest, UiResponse } from "../../protocol/session.ts";
import { applyEvent, withoutHost } from "../conversation/model/events.ts";
import { type ConversationState, createConversation } from "../conversation/model/state.ts";
import { conversationSummary } from "../conversation/model/summary.ts";
import { errorText, notify } from "../notices/notices.ts";
import type { Server } from "../transport/server.ts";

/** A request an agent waits on, and the conversation that asked. */
export interface PendingRequest {
	conversation: ConversationId;
	request: UiRequest;
}

/** One open session as the page holds it. */
export interface OpenSession {
	/** `opening` until the first snapshot; `stopped` once its host is gone. */
	status: "opening" | "open" | "failed" | "stopped";
	/** Why it failed to open, or why its host stopped. */
	error: string | undefined;
	cwd: string | undefined;
	conversations: ReadonlyMap<ConversationId, ConversationState>;
	/** Oldest first. */
	requests: readonly PendingRequest[];
	/** The conversations `load` asked for and couldn't have (a subagent that isn't this session's), until asked again. */
	unavailable: ReadonlySet<ConversationId>;
}

/** How an open session's main conversation stands, as the rail marks it. */
export type LiveStatus = ReturnType<typeof conversationSummary>["status"];

/** The page's open sessions. */
export interface OpenSessions {
	read(session: string): OpenSession | undefined;
	/** Each open session's status, by id: the same map until one changes. */
	statuses(): ReadonlyMap<string, { status: LiveStatus }>;
	subscribe(changed: () => void): () => void;
	/** Keep a session open while something shows it; the answer stops that. */
	follow(session: string): () => void;
	/** Open a session again: after a failed open, or once its host stopped. */
	reopen(session: string): void;
	/** Fetch a conversation of an open session that isn't held yet (the side chat, a subagent's). */
	load(session: string, conversation: ConversationId): void;
	/** Answer a request; it leaves the session's requests at once. */
	respond(session: string, id: string, response: UiResponse): Promise<void>;
	/** Calls `moved` when a host replaced a session by another (an extension's fork or switch). */
	onReplaced(moved: (from: string, to: string) => void): () => void;
	/** Open every followed session anew: the connection dropped and what they missed can't be known. */
	reopenAll(): void;
}

const OPENING: OpenSession = {
	status: "opening",
	error: undefined,
	cwd: undefined,
	conversations: new Map(),
	requests: [],
	unavailable: new Set(),
};

/** Follows the sessions the page opens. */
export function openSessions(server: Server): OpenSessions {
	const listeners = new Set<() => void>();
	const replacedListeners = new Set<(from: string, to: string) => void>();
	const sessions = new Map<string, OpenSession>();
	const followers = new Map<string, number>();
	// The last event number taken per conversation: an event at or below it is in the state already.
	const seqs = new Map<string, number>();
	// The conversations whose snapshot was asked for and isn't here: the events that came meanwhile, and whether the
	// host pushed a snapshot of its own in that time.
	const fetching = new Map<string, { events: SessionEvent[]; pushed: boolean }>();
	const keyOf = (session: string, conversation: ConversationId) => `${session}\n${conversation}`;
	const forget = (session: string) => {
		for (const map of [seqs, fetching]) {
			for (const key of [...map.keys()]) if (key.startsWith(`${session}\n`)) map.delete(key);
		}
	};

	let statuses: ReadonlyMap<string, { status: LiveStatus }> = new Map();

	const set = (session: string, next: OpenSession) => {
		sessions.set(session, next);
		summarize(session);
		for (const changed of listeners) changed();
	};

	// A streaming answer moves a state many times a second; its status changes rarely, and the map only then. A
	// session whose host is gone has no status of its own: what it was doing stopped with the host.
	const summarize = (session: string) => {
		const open = sessions.get(session);
		const main = open?.status === "open" ? open.conversations.get("main") : undefined;
		const now = main === undefined ? undefined : conversationSummary(main).status;
		if (statuses.get(session)?.status === now) return;
		const next = new Map(statuses);
		if (now === undefined) next.delete(session);
		else next.set(session, { status: now });
		statuses = next;
	};

	const take = (session: string, snapshot: SessionSnapshot) => {
		const now = sessions.get(session) ?? OPENING;
		seqs.set(keyOf(session, snapshot.conversation), snapshot.seq);
		const conversations = new Map(now.conversations).set(snapshot.conversation, createConversation(snapshot));
		// The snapshot says what its conversation waits on; the other conversations' requests stay.
		const requests = [
			...now.requests.filter((each) => each.conversation !== snapshot.conversation),
			...snapshot.requests.map((request) => ({ conversation: snapshot.conversation, request })),
		];
		set(session, { ...now, status: "open", error: undefined, cwd: snapshot.cwd, conversations, requests });
	};

	/** Takes the snapshot `asked` for, then the events of its conversation that came before it did. */
	const fetch = async (session: string, conversation: ConversationId, asked: Promise<SessionSnapshot>) => {
		const key = keyOf(session, conversation);
		const mine = { events: [] as SessionEvent[], pushed: false };
		fetching.set(key, mine);
		// Asked again since, or nobody follows the session any more: this answer is nobody's.
		const lapsed = () => fetching.get(key) !== mine;
		let snapshot: SessionSnapshot;
		try {
			snapshot = await asked;
		} catch (error) {
			if (lapsed()) return;
			fetching.delete(key);
			throw error;
		}
		if (lapsed()) return;
		fetching.delete(key);
		// A snapshot the host pushed meanwhile stays unless this one is the host's too, and later: the read-only
		// snapshot of a session's file never replaces its host's.
		if (!mine.pushed || (snapshot.live && snapshot.seq > (seqs.get(key) ?? -1))) take(session, snapshot);
		for (const event of mine.events) onEvent(session, event);
	};

	/** Another host has the session, or may: what is held was the old one's. */
	const startOver = (session: string) => {
		const now = sessions.get(session) ?? OPENING;
		const main = now.conversations.get("main");
		// Only the main conversation stays to be seen until the snapshot: the others are asked for again once it came.
		forget(session);
		set(session, {
			...now,
			status: "opening",
			error: undefined,
			conversations: new Map(main && [["main", main]]),
			unavailable: new Set(),
		});
	};

	const open = (session: string) => {
		startOver(session);
		fetch(session, "main", server.call("sessions.open", { session })).catch((error: unknown) => {
			set(session, { ...OPENING, status: "failed", error: errorText(error) });
		});
	};

	const onEvent = (session: string, event: SessionEvent) => {
		const now = sessions.get(session);
		if (now === undefined) return;
		// A stopped session's snapshot comes from its next host: another page started it again.
		if (now.status === "stopped" && event.type === "snapshot") startOver(session);
		const key = keyOf(session, event.conversation);
		const awaited = fetching.get(key);
		if (event.type === "snapshot") {
			take(session, event.snapshot);
			// What came before it is in it.
			if (awaited !== undefined) Object.assign(awaited, { events: [], pushed: true });
			return;
		}
		if (awaited !== undefined) {
			awaited.events.push(event);
			return;
		}
		if (event.seq <= (seqs.get(key) ?? -1)) return;
		seqs.set(key, event.seq);
		let { requests } = now;
		if (event.type === "ui_request")
			requests = [...requests, { conversation: event.conversation, request: event.request }];
		else if (event.type === "ui_dismiss") requests = requests.filter((each) => each.request.id !== event.id);
		else if (event.type === "notify") notify(event.level, event.message);
		const state = now.conversations.get(event.conversation);
		const conversations =
			state === undefined
				? now.conversations
				: new Map(now.conversations).set(event.conversation, applyEvent(state, event));
		if (requests !== now.requests || conversations !== now.conversations)
			set(session, { ...now, requests, conversations });
	};

	server.on("session.event", (event, session) => {
		if (session !== undefined) onEvent(session, event);
	});
	server.on("session.replaced", ({ to }, session) => {
		if (session !== undefined) for (const moved of replacedListeners) moved(session, to);
	});
	server.on("session.closed", ({ error }, session) => {
		const now = session === undefined ? undefined : sessions.get(session);
		if (session === undefined || now === undefined) return;
		const at = Date.now();
		const conversations = new Map([...now.conversations].map(([id, state]) => [id, withoutHost(state, at)]));
		set(session, { ...now, status: "stopped", error, conversations, requests: [] });
	});

	return {
		read: (session) => sessions.get(session),
		statuses: () => statuses,
		subscribe: (changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		follow: (session) => {
			const count = followers.get(session) ?? 0;
			followers.set(session, count + 1);
			if (count === 0) open(session);
			return () => {
				const left = (followers.get(session) ?? 1) - 1;
				if (left > 0) {
					followers.set(session, left);
					return;
				}
				followers.delete(session);
				sessions.delete(session);
				summarize(session);
				for (const changed of listeners) changed();
				forget(session);
				// Nobody shows it now; a failure to say so changes nothing the page shows.
				server.call("sessions.close", { session }).catch(() => {});
			};
		},
		reopen: open,
		load: (session, conversation) => {
			const mark = (unavailable: boolean) => {
				const now = sessions.get(session);
				if (now === undefined || now.unavailable.has(conversation) === unavailable) return;
				const next = new Set(now.unavailable);
				if (unavailable) next.add(conversation);
				else next.delete(conversation);
				set(session, { ...now, unavailable: next });
			};
			mark(false);
			fetch(session, conversation, server.call("session.snapshot", { session, conversation })).catch(() =>
				mark(true),
			);
		},
		respond: async (session, id, response) => {
			await server.call("session.uiRespond", { session, id, response });
			const now = sessions.get(session);
			if (now !== undefined)
				set(session, { ...now, requests: now.requests.filter((each) => each.request.id !== id) });
		},
		onReplaced: (moved) => {
			replacedListeners.add(moved);
			return () => replacedListeners.delete(moved);
		},
		reopenAll: () => {
			for (const session of followers.keys()) open(session);
		},
	};
}

/**
 * Opens a session before the page goes to it, so its screen is drawn whole at once: settles when it is open or failed
 * to, with what lets go of it. Its screen has to follow it by then to keep it open.
 */
export function openAhead(store: OpenSessions, session: string): Promise<() => void> {
	const letGo = store.follow(session);
	return new Promise((resolve) => {
		const look = () => {
			if (store.read(session)?.status === "opening") return;
			stop();
			resolve(letGo);
		};
		const stop = store.subscribe(look);
		look();
	});
}

/** The open sessions of the tree below. */
export const OpenSessionsContext = createContext<OpenSessions | undefined>(undefined);

/** The page's open sessions. */
export function useOpenSessions(): OpenSessions {
	const store = use(OpenSessionsContext);
	if (store === undefined) throw new Error("useOpenSessions needs an OpenSessionsContext above it");
	return store;
}

/** A session kept open while the caller is mounted, as the page holds it. */
export function useOpenSession(session: string): OpenSession {
	const store = useOpenSessions();
	useEffect(() => store.follow(session), [store, session]);
	return useSyncExternalStore(store.subscribe, () => store.read(session) ?? OPENING);
}

/** A conversation's state, once the page holds it; `undefined` until then. Asks for one the session's open didn't bring. */
export function useConversation(session: string, conversation: ConversationId): ConversationState | undefined {
	const store = useOpenSessions();
	const open = useSyncExternalStore(store.subscribe, () => store.read(session));
	const state = open?.conversations.get(conversation);
	const wanted = open?.status === "open" && state === undefined;
	useEffect(() => {
		if (wanted) store.load(session, conversation);
	}, [store, session, conversation, wanted]);
	return state;
}
