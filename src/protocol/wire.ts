// The envelope of every message between the page and the server, and between the server and a host.

import type { Events, Methods } from "./methods.ts";

/** A call of one method; answered by exactly one `Response` with the same id. */
export interface Request<M extends keyof Methods = keyof Methods> {
	id: number;
	method: M;
	params: Methods[M]["params"];
}

/** The answer to a `Request`. An error is words a person can read. */
export type Response<M extends keyof Methods = keyof Methods> =
	| { id: number; ok: true; result: Methods[M]["result"] }
	| { id: number; ok: false; error: string };

/** A message nobody asked for. `session` is set for events of one session. */
export interface Push<E extends keyof Events = keyof Events> {
	event: E;
	session?: string;
	data: Events[E];
}

/** What a page sends. */
export type ClientMessage = Request;

/** What a server sends. */
export type ServerMessage = Response | Push;
