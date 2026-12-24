// The page's connection to the server as views see it: typed calls and events by name, read from context.

import { createContext, use } from "react";
import type { Events, Methods } from "../../protocol/methods.ts";

/** What a call rejects with when the connection dropped before its answer: the server may have run it, or run it still. */
export class CallInterrupted extends Error {}

/** The page's connection to the server: typed calls, and events by name. */
export interface Server {
	call<M extends keyof Methods>(method: M, params: Methods[M]["params"]): Promise<Methods[M]["result"]>;
	on<E extends keyof Events>(event: E, handler: (data: Events[E], session: string | undefined) => void): () => void;
}

/** The connection the tree below talks to: the WebSocket client in the app, a fake on the fixture page. */
export const ServerContext = createContext<Server | undefined>(undefined);

/** The page's connection to the server. */
export function useServer(): Server {
	const server = use(ServerContext);
	if (server === undefined) throw new Error("useServer needs a ServerContext above it");
	return server;
}
