// The page's WebSocket to the server (`/ws`): typed calls answered by id, pushes handed to their listeners, and a
// reconnect with backoff when the socket drops. A call made while the socket is down waits for it; a call the drop
// interrupted fails, since nobody can say whether the server ran it.

import type { Events, Methods } from "../../protocol/methods.ts";
import type { ClientMessage, ServerMessage } from "../../protocol/wire.ts";
import { messages } from "./messages.ts";
import type { Server } from "./server.ts";

/** Whether the page reaches its server: connecting for the first time, connected, or waiting to try again. */
export type ConnectionState = "connecting" | "connected" | "waiting";

/** The server over a socket, with the socket's own state. */
export interface Connection extends Server {
	state(): ConnectionState;
	subscribe(changed: () => void): () => void;
	/** Calls `again` each time the socket is back after a drop: what was followed must be asked for anew. */
	onReconnect(again: () => void): () => void;
}

/** How long to wait before each try, in milliseconds; the last one repeats. */
const BACKOFF = [500, 1000, 2000, 4000, 8000];

/** Connects to the server at `url` and keeps the connection up for the page's life. */
export function connect(url: string): Connection {
	type Handler = (data: unknown, session: string | undefined) => void;
	const waiting = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>();
	const unsent: ClientMessage[] = [];
	const handlers = new Map<string, Set<Handler>>();
	const stateListeners = new Set<() => void>();
	const reconnectListeners = new Set<() => void>();
	let state: ConnectionState = "connecting";
	let socket: WebSocket | undefined;
	let nextId = 1;
	let tries = 0;
	let everConnected = false;

	const setState = (next: ConnectionState) => {
		state = next;
		for (const changed of stateListeners) changed();
	};

	const open = () => {
		const opening = new WebSocket(url);
		socket = opening;
		opening.onopen = () => {
			tries = 0;
			setState("connected");
			for (const message of unsent.splice(0)) opening.send(JSON.stringify(message));
			if (everConnected) for (const again of reconnectListeners) again();
			everConnected = true;
		};
		opening.onmessage = (event) => receive(event.data);
		opening.onclose = () => {
			socket = undefined;
			// A call not yet sent waits for the next socket; one already out can't be known to have run.
			const kept = new Set(unsent.map((message) => message.id));
			for (const [id, call] of waiting) {
				if (kept.has(id)) continue;
				waiting.delete(id);
				call.reject(new Error(messages.connectionLost));
			}
			setState("waiting");
			setTimeout(open, BACKOFF[Math.min(tries++, BACKOFF.length - 1)]);
		};
	};

	const receive = (raw: unknown) => {
		// The socket is a trust boundary: anything may arrive.
		let message: ServerMessage;
		try {
			message = JSON.parse(String(raw));
		} catch {
			return;
		}
		if (typeof message !== "object" || message === null) return;
		if ("event" in message) {
			for (const handler of handlers.get(message.event) ?? []) handler(message.data, message.session);
			return;
		}
		const call = waiting.get(message.id);
		if (call === undefined) return;
		waiting.delete(message.id);
		if (message.ok) call.resolve(message.result);
		else call.reject(new Error(message.error));
	};

	open();
	return {
		call<M extends keyof Methods>(method: M, params: Methods[M]["params"]) {
			return new Promise<Methods[M]["result"]>((resolve, reject) => {
				const message: ClientMessage = { id: nextId++, method, params };
				// The result's type is the method's: the server answers by the same contract.
				waiting.set(message.id, { resolve: resolve as (result: unknown) => void, reject });
				if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
				else unsent.push(message);
			});
		},
		on<E extends keyof Events>(event: E, handler: (data: Events[E], session: string | undefined) => void) {
			const set = handlers.get(event) ?? new Set<Handler>();
			handlers.set(event, set);
			// Stored by the event's name: its data is that event's.
			set.add(handler as Handler);
			return () => set.delete(handler as Handler);
		},
		state: () => state,
		subscribe: (changed) => {
			stateListeners.add(changed);
			return () => stateListeners.delete(changed);
		},
		onReconnect: (again) => {
			reconnectListeners.add(again);
			return () => reconnectListeners.delete(again);
		},
	};
}
