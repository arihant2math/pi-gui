// What a session row's menu does, as calls to the server. An act on a session nobody has open (a fork, an export,
// a share) needs its host: the session is opened for the act and closed after it.

import { useMemo } from "react";
import type { ShareDestination, ShareVisibility } from "../../protocol/methods.ts";
import { hrefOf, useRouter } from "../app/router.ts";
import { messages as noticeMessages } from "../notices/messages.ts";
import { errorText, notify } from "../notices/notices.ts";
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
	/** Where pi shares a session of the folder `cwd` unless told otherwise: its setting, and for `auto` the sign-ins. */
	shareDestination(cwd: string): Promise<ShareDestination>;
	/** Uploads the session; answers its link. */
	share(session: string, destination: ShareDestination, visibility: ShareVisibility): Promise<string>;
	/** Puts the session away as done for now, or brings it back. */
	settle(session: string, settled: boolean): Promise<void>;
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
			shareDestination: async (cwd) => {
				const [{ merged }, providers] = await Promise.all([
					server.call("global.settings", { cwd }),
					server.call("global.providers", null),
				]);
				const { sessionShareDestination: set } = merged;
				if (set === "radius" || set === "gist") return set;
				return providers.some(({ id, auth }) => id === "radius" && auth !== "none") ? "radius" : "gist";
			},
			share: (session, destination, visibility) =>
				withHost(
					session,
					async () => (await server.call("session.share", { session, destination, visibility })).url,
				),
			settle: async (session, settled) => {
				await server.call("sessions.settle", { session, settled });
			},
			remove: async (session) => {
				// Followed no longer, so that its end is not told on a screen that is about to go; a refused delete ended it
				// too, and a session still showing is opened again. Offline, this fails first: nothing ended.
				await server.call("sessions.close", { session });
				try {
					await server.call("sessions.delete", { session });
				} catch (error) {
					if (open.read(session) !== undefined) open.reopen(session);
					throw error;
				}
				const { route } = router.place();
				if (route.screen === "session" && route.session === session) router.go(hrefOf({ screen: "start" }));
			},
		};
	}, [server, open, router]);
}

/** Runs an act that has no place of its own to say a failure: it is said as a notice under `title`. */
export function orNotice(title: string, act: () => Promise<unknown>): void {
	act().catch((error: unknown) => notify("error", noticeMessages.failed(title, errorText(error))));
}

/** Stops following a session opened for one act; a failure to say so changes nothing the page shows. */
async function closeQuietly(server: Server, session: string): Promise<void> {
	await server.call("sessions.close", { session }).catch(() => {});
}
