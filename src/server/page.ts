// One connected page: the far end of a WebSocket, as the rest of the server sees it.

import type { WebSocket } from "ws";
import type { Events } from "../protocol/methods.ts";
import type { Push, ServerMessage } from "../protocol/wire.ts";

/** A page the server can tell things. */
export interface Page {
	/** Send a message, unless the page is already gone. */
	send(message: ServerMessage): void;
}

/** The page at the far end of a socket. */
export function pageOf(socket: WebSocket): Page {
	return {
		send(message) {
			if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
		},
	};
}

/** A push of one event, for one session when `session` is given. */
export function push<E extends keyof Events>(event: E, data: Events[E], session?: string): Push<E> {
	return session === undefined ? { event, data } : { event, session, data };
}
