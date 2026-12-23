// The sessions the server knows, as the rail and the session search list them: read once with `sessions.list`, kept
// current by `sessions.changed`. One per connection; views read it from context.

import { createContext, use, useSyncExternalStore } from "react";
import type { SessionSummary } from "../../protocol/methods.ts";
import { errorText } from "../notices/notices.ts";
import type { Server } from "../transport/server.ts";

/** The session list and how far its loading got. */
export type SessionIndex =
	| { kind: "loading" }
	| { kind: "failed"; error: string }
	| { kind: "ready"; sessions: SessionSummary[] };

/** The session list, followed. */
export interface SessionIndexStore {
	read(): SessionIndex;
	subscribe(changed: () => void): () => void;
	/** Ask for the list again: after a failed load, or when the connection is back. */
	load(): void;
}

/** Follows the server's session list. */
export function sessionIndexStore(server: Server): SessionIndexStore {
	const listeners = new Set<() => void>();
	const byId = new Map<string, SessionSummary>();
	let index: SessionIndex = { kind: "loading" };
	const set = (next: SessionIndex) => {
		index = next;
		for (const changed of listeners) changed();
	};
	const load = () => {
		if (index.kind === "failed") set({ kind: "loading" });
		server.call("sessions.list", null).then(
			(sessions) => {
				byId.clear();
				for (const session of sessions) byId.set(session.id, session);
				set({ kind: "ready", sessions });
			},
			(error: unknown) => {
				if (index.kind !== "ready") set({ kind: "failed", error: errorText(error) });
			},
		);
	};
	server.on("sessions.changed", ({ upserts, removed }) => {
		if (index.kind !== "ready") return;
		for (const session of upserts) byId.set(session.id, session);
		for (const id of removed) byId.delete(id);
		set({ kind: "ready", sessions: [...byId.values()] });
	});
	load();
	return {
		read: () => index,
		subscribe: (changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		load,
	};
}

/** The session list of the tree below. */
export const SessionIndexContext = createContext<SessionIndexStore | undefined>(undefined);

/** The session list's store. */
export function useSessionIndexStore(): SessionIndexStore {
	const store = use(SessionIndexContext);
	if (store === undefined) throw new Error("useSessionIndex needs a SessionIndexContext above it");
	return store;
}

/** The session list, followed. */
export function useSessionIndex(): SessionIndex {
	const store = useSessionIndexStore();
	return useSyncExternalStore(store.subscribe, store.read);
}
