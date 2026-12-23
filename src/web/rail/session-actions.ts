// What a session row's menu does, as calls to the server. An act on a session nobody has open (a fork, an export)
// needs its host: the session is opened for the act and closed after it.

import { useMemo } from "react";
import { hrefOf, useRouter } from "../app/router.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { type Server, useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";

/** The acts of a session row's menu. Each rejects with words a person can read. */
export interface SessionActions {
	rename(session: string, name: string): Promise<void>;
	/** Makes a new session from the whole of this one and goes to it. */
	fork(session: string): Promise<void>;
	/** Writes the session to a file; answers the file's path. */
	exportTo(session: string, format: "html" | "jsonl"): Promise<string>;
	/** Deletes the session; the start screen shows if it was the one showing. */
	remove(session: string): Promise<void>;
}

/** The session acts over the page's server. */
export function useSessionActions(): SessionActions {
	const server = useServer();
	const open = useOpenSessions();
	const router = useRouter();
	return useMemo(() => {
		/** Runs `act` with the session's host up: a session the page doesn't show is opened for it. */
		const withHost = async <T>(session: string, act: (leafId: string | null) => Promise<T>): Promise<T> => {
			const shown = open.read(session) !== undefined;
			const snapshot = await server.call(shown ? "session.snapshot" : "sessions.open", { session });
			try {
				return await act(snapshot.leafId);
			} finally {
				if (!shown) await closeQuietly(server, session);
			}
		};
		return {
			rename: async (session, name) => {
				await server.call("sessions.rename", { session, name });
			},
			fork: (session) =>
				withHost(session, async (leafId) => {
					if (leafId === null) throw new Error(messages.nothingToFork);
					const forked = await server.call("session.fork", { session, entryId: leafId, position: "at" });
					if (forked.session !== undefined) router.go(hrefOf({ screen: "session", session: forked.session }));
				}),
			exportTo: (session, format) =>
				withHost(session, async () => (await server.call("session.export", { session, format })).path),
			remove: async (session) => {
				await server.call("sessions.delete", { session });
				const { route } = router.place();
				if (route.screen === "session" && route.session === session) router.go(hrefOf({ screen: "start" }));
			},
		};
	}, [server, open, router]);
}

/** Stops following a session opened for one act; a failure to say so changes nothing the page shows. */
async function closeQuietly(server: Server, session: string): Promise<void> {
	await server.call("sessions.close", { session }).catch(() => {});
}
